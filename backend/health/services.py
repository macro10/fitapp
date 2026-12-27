"""Writes of the health signals. Every write is wrapped: telemetry must never break a request."""
import traceback
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.db.models import F
from django.utils import timezone

from workouts.services.records_service import new_york_today

from . import scrub as scrubbing
from .models import ErrorGroup, RouteDay, ScreenDay
from .routes import frontend_route

RETENTION_DAYS = 90
SLOW_MS = 500
MAX_SCREEN_ITEMS = 50
MAX_VIEWS_PER_ITEM = 1000
MESSAGE_CUT, STACK_CUT = 2000, 2 * scrubbing.STACK_MAX  # what the scrub gets to see at most
MAX_NEW_GROUPS_PER_DAY = 200  # per source (frontend, backend); setting HEALTH_SIGNALS_MAX_NEW_GROUPS_PER_DAY
FRONTEND_KINDS = ('error', 'rejection', 'render', 'network')
METHODS = ('GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS')


def _safely(write, *args):
    """Run a write; a failure is swallowed and leaves a surrounding transaction usable."""
    try:
        if connection.in_atomic_block:
            with transaction.atomic():
                write(*args)
        else:
            write(*args)
    except Exception:
        pass


def _upsert(model, keys, values, sums, maxes=()):
    """One INSERT ... ON CONFLICT statement that adds `values` rows onto existing ones."""
    quote = connection.ops.quote_name
    table = quote(model._meta.db_table)
    columns = [model._meta.get_field(name).column for name in (*keys, *sums, *maxes)]
    updates = [f'{quote(c)} = {table}.{quote(c)} + excluded.{quote(c)}' for c in sums]
    updates += [
        f'{quote(c)} = CASE WHEN excluded.{quote(c)} > {table}.{quote(c)} '
        f'THEN excluded.{quote(c)} ELSE {table}.{quote(c)} END' for c in maxes
    ]
    row = '(' + ', '.join(['%s'] * len(columns)) + ')'
    sql = (
        f'INSERT INTO {table} ({", ".join(quote(c) for c in columns)}) '
        f'VALUES {", ".join([row] * len(values))} '
        f'ON CONFLICT ({", ".join(quote(model._meta.get_field(k).column) for k in keys)}) '
        f'DO UPDATE SET {", ".join(updates)}'
    )
    with connection.cursor() as cursor:
        cursor.execute(sql, [param for value in values for param in value])


def _day_param(day):
    return connection.ops.adapt_datefield_value(day)


def _write_route_day(day, method, route, ms, status):
    _upsert(
        RouteDay, ('date', 'method', 'route'),
        [(_day_param(day), method, route, 1, ms, int(ms >= SLOW_MS), int(status >= 500), ms)],
        sums=('count', 'total_ms', 'slow_count', 'error_count'), maxes=('max_ms',),
    )


def record_request(method, route, ms, status):
    method = method if method in METHODS else 'OTHER'
    _safely(_write_route_day, new_york_today(), method, route, max(0, ms), status)
    prune_if_due()


def _write_screens(day, user_id, counts):
    _upsert(
        ScreenDay, ('date', 'user', 'route'),
        [(_day_param(day), user_id, route, views) for route, views in sorted(counts.items())],
        sums=('views',),
    )


def record_screens(user, items):
    """items: the request's `views` list. More than 50 items: the rest is dropped."""
    if not isinstance(items, list):
        return
    counts = {}
    for item in items[:MAX_SCREEN_ITEMS]:
        if not isinstance(item, dict):
            continue
        count = item.get('count')
        if not isinstance(count, int) or isinstance(count, bool) or count < 1:
            continue
        route = frontend_route(item.get('route'))
        counts[route] = counts.get(route, 0) + min(count, MAX_VIEWS_PER_ITEM)
    if counts:
        _safely(_write_screens, new_york_today(), user.pk, counts)
        prune_if_due()


def _write_error(fingerprint, fields):
    now = timezone.now()
    seen_again = dict(count=F('count') + 1, last_seen=now, **fields)
    if ErrorGroup.objects.filter(fingerprint=fingerprint).update(**seen_again):
        return
    # A flood of made-up errors cannot fill the table: known groups still count up above.
    # Each source has its own cap, so a frontend flood never blocks new backend groups.
    limit = getattr(settings, 'HEALTH_SIGNALS_MAX_NEW_GROUPS_PER_DAY', MAX_NEW_GROUPS_PER_DAY)
    new_today = ErrorGroup.objects.filter(source=fields['source'], first_seen__gt=now - timedelta(days=1))
    if new_today.count() >= limit:
        return
    try:
        with transaction.atomic():
            ErrorGroup.objects.create(fingerprint=fingerprint, first_seen=now, last_seen=now, **fields)
    except IntegrityError:  # another request created it just now
        ErrorGroup.objects.filter(fingerprint=fingerprint).update(**seen_again)


def _record_error(source, kind, message, stack, frame, route, user, status, user_agent):
    fields = dict(
        source=source, kind=kind, message=message[:scrubbing.MESSAGE_MAX], stack=stack,
        route=route, release=settings.RELEASE, last_user=user, last_status=status,
        last_user_agent=scrubbing.user_agent_family(user_agent),
    )
    _safely(_write_error, scrubbing.fingerprint(source, message, frame), fields)
    prune_if_due()


def record_frontend_error(data, user, user_agent):
    """data: the parsed report. Anything malformed is dropped without a word."""
    message, stack, kind, status = data.get('message'), data.get('stack', ''), data.get('kind'), data.get('status')
    if not isinstance(message, str) or not message[:MESSAGE_CUT].strip() or kind not in FRONTEND_KINDS:
        return
    if not isinstance(stack, str):
        stack = ''
    if not isinstance(status, int) or isinstance(status, bool) or not 100 <= status <= 599:
        status = None
    # Cut, scrub, cut again: no pattern ever runs on more than this, whatever a client sends
    message = scrubbing.scrub(scrubbing.cut(message, MESSAGE_CUT).strip())
    stack = scrubbing.scrub(scrubbing.cut(stack, STACK_CUT))[:scrubbing.STACK_MAX]
    _record_error(
        ErrorGroup.FRONTEND, kind, message, stack, scrubbing.top_frame(stack),
        frontend_route(data.get('route')), user, status, user_agent,
    )


def _is_project_file(filename):
    """Inside backend/, and not an installed package (a local venv can live there)."""
    path = Path(filename)
    return settings.BASE_DIR in path.parents and 'site-packages' not in path.parts


def _blamed_frame(tb):
    """Index of the deepest frame in the project's own code; the raising frame when there is none."""
    files = [frame.f_code.co_filename for frame, _ in traceback.walk_tb(tb)]
    own = [index for index, filename in enumerate(files) if _is_project_file(filename)]
    return own[-1] if own else len(files) - 1


def _qualified_name(frame):
    code = frame.f_code
    return f"{frame.f_globals.get('__name__', '?')}.{getattr(code, 'co_qualname', code.co_name)}"


def record_backend_error(exc, route, user, user_agent):
    """An unexpected exception of a view, status 500.

    The exception's own text is never read (it can quote what a user sent): the message is
    "Class in module.function" and the stack is "file:line function" per frame, no source lines.
    The function is the deepest one in the project's own code, and the group is that frame plus
    the route: the same library exception from two endpoints or two bugs stays two groups.
    """
    walked = list(traceback.walk_tb(exc.__traceback__))
    frames = [
        f"{'/'.join(Path(frame.f_code.co_filename).parts[-3:])}:{lineno} {frame.f_code.co_name}"
        for frame, lineno in walked
    ]
    message, blamed = type(exc).__name__, ''
    if walked:
        index = _blamed_frame(exc.__traceback__)
        message += f' in {_qualified_name(walked[index][0])}'
        blamed = scrubbing.normalize(frames[index])
    _record_error(
        ErrorGroup.BACKEND, 'exception', message, '\n'.join(frames)[-scrubbing.STACK_MAX:],
        f'{blamed}|{route}', route, user, 500, user_agent,
    )


def _prune(today):
    cutoff = today - timedelta(days=RETENTION_DAYS)
    ErrorGroup.objects.filter(last_seen__lt=timezone.now() - timedelta(days=RETENTION_DAYS)).delete()
    ScreenDay.objects.filter(date__lt=cutoff).delete()
    RouteDay.objects.filter(date__lt=cutoff).delete()


def prune_if_due():
    """Delete rows older than 90 days, at most once a day (per cache), on a write; no cron."""
    try:
        today = new_york_today()
        if not cache.add(f'health:pruned:{today}', 1, 2 * 86400):
            return
    except Exception:
        return
    _safely(_prune, today)

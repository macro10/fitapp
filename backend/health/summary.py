"""The admin's Health summary: a few bounded queries and one plain line per section.

It only reads what the health tables hold (patterns and counts), and names no user.
"""
from datetime import timedelta

from django.db.models import Count, Max, Sum
from django.utils import timezone

from workouts.services.records_service import new_york_today

from .models import ErrorGroup, RouteDay, ScreenDay
from .routes import FRONTEND_ROUTES

ERROR_DAYS = 7
SCREEN_DAYS = 30
API_DAYS = 7
TOP = 15
# Known routes nobody can stay on (they redirect at once) and dev-only routes: never "not opened".
# Kept here, not in routes.py: that list mirrors the frontend's routes one to one.
REDIRECT_ROUTES = frozenset({'/log', '/analytics/volume'})
DEV_PREFIX = '/dev/'


def _times(count):
    return 'once' if count == 1 else f'{count} times'


def _is_screen(route):
    return route not in REDIRECT_ROUTES and not route.startswith(DEV_PREFIX)


def notable_errors(rows, since):
    """`rows`: error groups, most frequent first; `since`: start of the window (for "first seen").

    A group only stores its count since it was first seen, so the line says "in total".
    """
    if not rows:
        return f'No errors in the last {ERROR_DAYS} days.'
    top = rows[0]
    where = ', '.join(part for part in (top['source'], top['route']) if part)
    line = f"Most frequent: {top['message']} ({where}), {_times(top['count'])} in total"
    if top['first_seen'] >= since:
        line += f', first seen in the last {ERROR_DAYS} days'
    return line + '.'


def notable_screens(rows, active_users, not_opened):
    """`rows`: screens, most used first; `not_opened`: known route patterns without a view."""
    if not rows:
        return f'No screen views in the last {SCREEN_DAYS} days.'
    top = rows[0]
    users = 'user' if active_users == 1 else 'users'
    line = f"Most used: {top['route']}, opened by {top['users']} of {active_users} active {users} ({top['share']}%)."
    if len(not_opened) == 1:
        line += ' 1 known screen was not opened.'
    elif not_opened:
        line += f' {len(not_opened)} known screens were not opened.'
    return line


def notable_api(rows):
    """Server errors come before slowness; `rows` may be in any order."""
    if not rows:
        return f'No API requests in the last {API_DAYS} days.'
    failing = max(rows, key=lambda row: row['errors'])
    if failing['errors']:
        return f"Server errors: {failing['method']} {failing['route']} answered with a 5xx {_times(failing['errors'])}."
    slowest = max(rows, key=lambda row: row['avg_ms'])
    return f"Slowest: {slowest['method']} {slowest['route']}, {slowest['avg_ms']} ms average."


def _errors(now):
    since = now - timedelta(days=ERROR_DAYS)
    rows = list(
        ErrorGroup.objects.filter(last_seen__gte=since).order_by('-count', '-last_seen')
        .values('message', 'source', 'route', 'count', 'last_seen', 'first_seen', 'release')[:TOP])
    return {'rows': rows, 'notable': notable_errors(rows, since)}


def _screens(today):
    window = ScreenDay.objects.filter(date__gt=today - timedelta(days=SCREEN_DAYS))
    active_users = window.aggregate(n=Count('user', distinct=True))['n']
    rows = [
        {'route': row['route'], 'views': row['total'], 'users': row['users'],
         'share': round(100 * row['users'] / active_users)}
        for row in window.values('route').annotate(total=Sum('views'), users=Count('user', distinct=True))
    ]
    rows.sort(key=lambda row: (-row['users'], -row['views'], row['route']))
    opened = {row['route'] for row in rows}
    not_opened = sorted(route for route in FRONTEND_ROUTES if route not in opened and _is_screen(route))
    return {'rows': rows, 'active_users': active_users, 'not_opened': not_opened,
            'notable': notable_screens(rows, active_users, not_opened)}


def _api(today):
    window = RouteDay.objects.filter(date__gt=today - timedelta(days=API_DAYS))
    rows = [
        {'method': row['method'], 'route': row['route'], 'count': row['requests'],
         'avg_ms': round(row['ms'] / row['requests']), 'max_ms': row['slowest'],
         'slow_pct': round(100 * row['slow'] / row['requests']), 'errors': row['failed']}
        for row in window.values('method', 'route').annotate(
            requests=Sum('count'), ms=Sum('total_ms'), slowest=Max('max_ms'),
            slow=Sum('slow_count'), failed=Sum('error_count'))
        if row['requests']
    ]
    rows.sort(key=lambda row: (-row['avg_ms'], row['route'], row['method']))
    per_day = dict(window.values_list('date').annotate(requests=Sum('count')))
    days = [{'date': day, 'count': per_day.get(day, 0)}
            for day in (today - timedelta(days=n) for n in range(API_DAYS))]
    return {'rows': rows[:TOP], 'days': days, 'notable': notable_api(rows)}


def build_summary(now=None, today=None):
    """Five queries, however much data there is."""
    today = today or new_york_today()
    return {
        'errors': _errors(now or timezone.now()),
        'screens': _screens(today),
        'api': _api(today),
        'error_days': ERROR_DAYS, 'screen_days': SCREEN_DAYS, 'api_days': API_DAYS, 'top': TOP,
    }

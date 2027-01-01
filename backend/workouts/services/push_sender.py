"""
Sends what is in the outbox, in a thread of its own: requests only write rows and wake it.

What is said is made from the rows as they are when it is sent, so nothing goes out about something that is gone, seen in
the app or from someone who is no longer a friend.
"""
import logging
import threading
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import connection, transaction
from django.db.models import Max, Min
from django.utils import timezone

from ..models import (
    FALLBACK_ZONE, CrewInvitation, FriendRequest, NotificationSettings, PushOutbox, PushSubscription, UserProfile,
)
from .comment_service import comments_to
from .feed_service import visible_kudos
from .push_client import FAILED, GONE, SENT, post_push, public_key
from .push_service import SWITCH_OF, Kind

logger = logging.getLogger(__name__)

ONE_PER = timedelta(minutes=10)  # at most one notification per tag in this time
MAX_TRIES = 3
RETRY_AFTER = timedelta(minutes=1)
KEEP = timedelta(days=1)
QUIET_FROM, QUIET_UNTIL = 22, 8  # o'clock, where the device is


# --- What it says ---

def _news(kind, user_id):
    """The rows of this kind that `user_id` sees in the app, from others."""
    if kind == Kind.COMMENT:
        return comments_to(user_id).select_related('user', 'workout')
    if kind == Kind.REACTION:
        return visible_kudos().filter(workout__user=user_id).select_related('user', 'workout')
    if kind == Kind.FRIEND_REQUEST:
        return FriendRequest.objects.filter(to_user=user_id).select_related('from_user')
    return CrewInvitation.objects.filter(to_user=user_id).select_related('from_user', 'crew')


def _who(people):
    names = list(dict.fromkeys(person.username for person in people))
    others = len(names) - 1
    if not others:
        return names[0]
    return f'{names[0]} and {others} other{"s" if others > 1 else ""}'


def _message(rows):
    """One message for rows of one tag, or None when nothing is left to say. Never a comment's text or a number of the workout."""
    user_id, kind = rows[0].user_id, rows[0].kind
    wanted = NotificationSettings.objects.filter(user_id=user_id, user__is_active=True, **{SWITCH_OF[kind]: True})
    if not wanted.exists():
        return None
    news = _news(kind, user_id).filter(id__in=[row.subject_id for row in rows]).order_by('id')
    seen_at = UserProfile.objects.filter(user_id=user_id).values_list('social_seen_at', flat=True).first()
    if seen_at is not None:
        news = news.filter(created_at__gt=seen_at)
    news = list(news)
    if not news:
        return None
    if kind in (Kind.COMMENT, Kind.REACTION):
        workout = news[0].workout
        if kind == Kind.REACTION:
            did = f'reacted to your {workout.name}'
        elif all(n.reply_to_user_id == user_id for n in news):
            did = 'replied to you'
        else:
            did = f'commented on your {workout.name}'
        body = f'{_who(n.user for n in news)} {did}'
        url = f'/friends/workouts/{workout.pk}'
    elif kind == Kind.FRIEND_REQUEST:
        body = f'{news[0].from_user.username} wants to be friends'
        url = '/friends/manage'
    else:
        body = f'{_who(n.from_user for n in news)} invited you to {news[0].crew.name}'
        url = '/friends/crew'
    return {'title': 'FitApp', 'body': body, 'url': url, 'tag': rows[0].tag}


# --- When ---

def _seconds_until_night(device):
    """Until the device's quiet hours begin; 0 during them."""
    try:
        zone = ZoneInfo(device.time_zone)
    except (KeyError, ValueError, OSError):
        zone = FALLBACK_ZONE
    now = timezone.now().astimezone(zone)
    if not QUIET_UNTIL <= now.hour < QUIET_FROM:
        return 0
    night = now.replace(hour=QUIET_FROM, minute=0, second=0, microsecond=0)
    return max(1, int((night - now).total_seconds()))


@transaction.atomic
def _claim():
    """
    The rows of one message that is due, marked as sent so that no other process takes them too; None when nothing is due,
    [] when there was nothing to send after all (ask again).
    """
    now = timezone.now()
    due = PushOutbox.objects.filter(due_at__lte=now)
    # One sender per user at a time; another process' user is skipped, not waited for
    chosen = (
        NotificationSettings.objects.select_for_update(skip_locked=True)
        .filter(user_id__in=due.values('user_id')).order_by('user_id').first()
    )
    if chosen is None:
        return None
    first = due.filter(user_id=chosen.user_id).order_by('due_at', 'id').first()
    if first is None:
        return []  # another process took it just before the lock was ours
    same = PushOutbox.objects.filter(user_id=first.user_id, tag=first.tag)
    if first.sent_at is None:
        rows = same.filter(sent_at=None)
        last = same.aggregate(last=Max('sent_at'))['last']
        if last is not None and now < last + ONE_PER:
            rows.update(due_at=last + ONE_PER)
            return []
    else:
        rows = same.filter(sent_at=first.sent_at, due_at__isnull=False)  # another try
    claimed = list(rows.order_by('id'))
    PushOutbox.objects.filter(id__in=[row.id for row in claimed]).update(due_at=None, sent_at=first.sent_at or now)
    return claimed


def _deliver(rows):
    """To each device of the user (on another try, those it failed on), all checked again right before each one."""
    ids, user_id, tries, retry_on = [row.id for row in rows], rows[0].user_id, rows[0].tries + 1, rows[0].retry_on
    devices = PushSubscription.objects.filter(user_id=user_id)
    if retry_on is not None:
        devices = devices.filter(id__in=retry_on)
    reached, failed = False, []
    for device_id in list(devices.order_by('id').values_list('id', flat=True)):
        device = PushSubscription.objects.filter(id=device_id, user_id=user_id).first()
        seconds = _seconds_until_night(device) if device else 0
        if not seconds:
            continue
        message = _message(rows)
        if message is None:
            break
        answer = post_push(device, message, seconds)
        if answer == SENT:
            reached = True
        elif answer == GONE:
            PushSubscription.objects.filter(id=device_id).delete()
        elif answer == FAILED:
            failed.append(device_id)
    sent = PushOutbox.objects.filter(id__in=ids)
    if failed and tries < MAX_TRIES:
        sent.update(due_at=timezone.now() + RETRY_AFTER * tries, tries=tries, retry_on=failed)
    elif not reached and not failed and retry_on is None:
        sent.delete()  # nothing went out, so the next one doesn't have to wait


def send_due():
    """Sends what is due now. Returns the seconds until there is more, or None."""
    if public_key() is None:
        return None
    PushOutbox.objects.filter(created_at__lt=timezone.now() - KEEP).delete()
    while (rows := _claim()) is not None:
        if rows:
            try:
                _deliver(rows)
            except Exception:
                logger.exception('A notification could not be sent')
    next_due = PushOutbox.objects.aggregate(next=Min('due_at'))['next']
    return None if next_due is None else max(1, (next_due - timezone.now()).total_seconds())


# --- The thread: one per process ---

_wake = threading.Event()
_starting = threading.Lock()
_thread = None


def _run():
    while True:
        _wake.clear()
        try:
            wait = send_due()
        except Exception:
            logger.exception('Notifications could not be sent')
            wait = 60
        finally:
            connection.close()  # it may sleep for days
        _wake.wait(wait)


def wake():
    """Has the thread look at the outbox now, starting it if it doesn't run in this process yet."""
    global _thread
    if not settings.PUSH_SENDER_THREAD or public_key() is None:
        return
    _wake.set()
    with _starting:
        if _thread is None or not _thread.is_alive():
            _thread = threading.Thread(target=_run, name='push-sender', daemon=True)
            _thread.start()

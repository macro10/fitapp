"""Notifications: who wants them on which device, and the outbox a request writes to. Sending is push_sender's."""
import logging

from django.db import DatabaseError, transaction
from django.utils import timezone

from ..models import NotificationSettings, PushOutbox, PushSubscription
from .push_client import public_key

logger = logging.getLogger(__name__)

MAX_DEVICES = 10
SWITCHES = ('comments', 'requests', 'reactions')
Kind = PushOutbox.Kind
# The switch each kind belongs to
SWITCH_OF = {
    Kind.COMMENT: 'comments',
    Kind.REACTION: 'reactions',
    Kind.FRIEND_REQUEST: 'requests',
    Kind.CREW_INVITATION: 'requests',
}


def _wake_sender():
    from . import push_sender  # it imports the services that call notify
    push_sender.wake()


def _notify(user_id, kind, subject, tag):
    """
    Puts a notification for `user_id` about `subject` (a row) in the outbox, in the caller's transaction; the sender
    wakes when that commits. Whatever goes wrong here, the caller goes on.
    """
    if public_key() is None:
        return
    try:
        with transaction.atomic():
            wanted = NotificationSettings.objects.filter(
                user_id=user_id, user__push_subscriptions__isnull=False, **{SWITCH_OF[kind]: True},
            )
            if not wanted.exists():
                return
            PushOutbox.objects.create(
                user_id=user_id, kind=kind, subject_id=subject.pk, tag=tag, due_at=timezone.now(),
            )
            transaction.on_commit(_wake_sender, robust=True)
    except DatabaseError:
        logger.exception('A notification could not be put in the outbox')


def notify_comment(comment):
    """The workout's owner and, for a reply, whom it answers: each once, never the writer."""
    for user_id in {comment.workout.user_id, comment.reply_to_user_id} - {comment.user_id, None}:
        _notify(user_id, Kind.COMMENT, comment, f'comments-{comment.workout_id}')


def notify_reaction(kudos):
    _notify(kudos.workout.user_id, Kind.REACTION, kudos, f'reactions-{kudos.workout_id}')


def notify_friend_request(request):
    _notify(request.to_user_id, Kind.FRIEND_REQUEST, request, f'friend-request-{request.from_user_id}')


def notify_crew_invitation(invitation):
    _notify(invitation.to_user_id, Kind.CREW_INVITATION, invitation, f'crew-{invitation.crew_id}')


class PushService:
    @staticmethod
    def overview(user):
        key = public_key()
        chosen = NotificationSettings.objects.filter(user=user).first() or NotificationSettings()
        return {
            'available': key is not None,
            'public_key': key,
            'settings': {switch: getattr(chosen, switch) for switch in SWITCHES},
        }

    @staticmethod
    def change_settings(user, switches):
        NotificationSettings.objects.update_or_create(user=user, defaults=switches)

    @staticmethod
    @transaction.atomic
    def register(user, endpoint, p256dh, auth, time_zone):
        """
        Notifications on for this device, and only for this user: it moves when someone else had it. Past MAX_DEVICES
        the one registered longest ago goes. Nothing happens while notifications are off on the server.
        """
        if public_key() is None:
            return
        NotificationSettings.objects.get_or_create(user=user)
        NotificationSettings.objects.select_for_update().get(user=user)  # one at a time, so that the count holds
        PushSubscription.objects.update_or_create(endpoint=endpoint, defaults={
            'user': user, 'p256dh': p256dh, 'auth': auth, 'time_zone': time_zone, 'created_at': timezone.now(),
        })
        devices = PushSubscription.objects.filter(user=user).order_by('-created_at', '-id')
        too_many = list(devices.values_list('id', flat=True)[MAX_DEVICES:])
        if too_many:
            PushSubscription.objects.filter(id__in=too_many).delete()

    @staticmethod
    def remove(user, endpoint):
        """Idempotent; another user's device stays."""
        PushSubscription.objects.filter(user=user, endpoint=endpoint).delete()

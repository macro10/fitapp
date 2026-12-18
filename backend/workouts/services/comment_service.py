"""Comments on a workout: seen and written by whoever may see the workout (ADR 0004)."""
import re
import unicodedata
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, F, Max, Q
from django.utils import timezone

from ..models import Workout, WorkoutComment
from .friendship_service import is_self_or_friend, writer_is_friend_of_owner
from .push_service import notify_comment

MAX_COMMENTS_PER_MINUTE = 10

_LINE_BREAK = re.compile('\r\n|[\r\v\f\x85\u2028\u2029]')
# Invisible, but part of visible ones: joined emoji and Persian spelling
_JOINERS = '\u200c\u200d'


def clean_comment_text(raw):
    """Trimmed, at most one blank line in a row, without control, text-direction and other invisible characters."""
    text = _LINE_BREAK.sub('\n', raw).replace('\t', ' ')
    text = ''.join(
        c for c in text
        if c == '\n' or c in _JOINERS or unicodedata.category(c) not in ('Cc', 'Cf', 'Cs')
    )
    text = '\n'.join(line.rstrip() for line in text.split('\n'))
    text = re.sub('\n{3,}', '\n\n', text).strip()
    return text if text.strip(_JOINERS + '\ufe0f') else ''


class CommentError(Exception):
    """A comment that can't be posted; `status` is the HTTP status, `code` a stable key."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def visible_comments():
    """
    Comments that still show: the writer is the workout's owner or currently their friend. Like Kudos, rows stay
    after an unfriend. Callers must also only ask about workouts the viewer may see.
    """
    return WorkoutComment.objects.filter(Q(user=F('workout__user')) | Exists(writer_is_friend_of_owner()))


def attach_comments(workouts):
    """Sets `comment_count` and `latest_comment` (or None) of each (visible) workout, in two queries."""
    per_workout = (
        visible_comments()
        .filter(workout_id__in=[w.id for w in workouts])
        .order_by()
        .values('workout_id')
        .annotate(count=Count('id'), latest_id=Max('id'))
    )
    found = {row['workout_id']: row for row in per_workout}
    latest = WorkoutComment.objects.select_related('user').in_bulk([row['latest_id'] for row in found.values()])
    for w in workouts:
        row = found.get(w.id)
        w.latest_comment = latest.get(row['latest_id']) if row else None
        w.comment_count = row['count'] if row else 0


def _visible_workout(viewer, workout_id):
    workout = Workout.objects.select_related('user').filter(id=workout_id).first()
    return workout if workout is not None and is_self_or_friend(viewer, workout.user) else None


class CommentService:
    """Every method answers None for a workout or comment the viewer may not see or touch (callers answer 404)."""

    @staticmethod
    def list(viewer, workout_id):
        """The workout's comments, oldest first."""
        workout = _visible_workout(viewer, workout_id)
        if workout is None:
            return None
        return visible_comments().filter(workout=workout).select_related('user', 'workout')

    @staticmethod
    def post(viewer, workout_id, text, client_id):
        """
        Returns (comment, created). Sending the same `client_id` again gives the comment it made the first time.
        Raises CommentError(429) past MAX_COMMENTS_PER_MINUTE.
        """
        workout = _visible_workout(viewer, workout_id)
        if workout is None:
            return None
        try:
            with transaction.atomic():
                # One post at a time per user, so two at once can't both be the last one allowed
                User.objects.select_for_update(no_key=True).get(pk=viewer.pk)
                sent_before = WorkoutComment.objects.filter(user=viewer, client_id=client_id).first()
                if sent_before is not None:
                    if sent_before.workout_id != workout.id:
                        raise CommentError(409, 'client_id_used', 'This comment was sent to another workout.')
                    return sent_before, False
                a_minute_ago = timezone.now() - timedelta(minutes=1)
                recent = WorkoutComment.objects.filter(user=viewer, created_at__gt=a_minute_ago).count()
                if recent >= MAX_COMMENTS_PER_MINUTE:
                    raise CommentError(429, 'too_many_comments',
                                       "That's a lot of comments at once. Try again in a minute.")
                comment = WorkoutComment.objects.create(user=viewer, workout=workout, text=text, client_id=client_id)
                notify_comment(comment)
                return comment, True
        except IntegrityError:
            return None  # the workout was deleted meanwhile

    @staticmethod
    def delete(viewer, workout_id, comment_id):
        """One's own comment, or any on one's own workout. Returns True when it is deleted."""
        workout = _visible_workout(viewer, workout_id)
        if workout is None:
            return None
        comments = visible_comments().filter(workout=workout, id=comment_id)
        if workout.user_id != viewer.pk:
            comments = comments.filter(user=viewer)
        comment = comments.first()
        if comment is None:
            return None
        comment.delete()
        return True

"""Comments on a workout: seen and written by whoever may see the workout (ADR 0004)."""
import re
import unicodedata
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import BooleanField, Count, Exists, ExpressionWrapper, F, Max, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.utils import timezone

from ..models import CommentLike, Workout, WorkoutComment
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


def _may_see(person, owner='workout__user'):
    """Condition: the user in the field `person` is the workout's owner or currently their friend."""
    return Q(**{person: F(owner)}) | Exists(writer_is_friend_of_owner(f'{person}_id', f'{owner}_id'))


def visible_comments():
    """
    Comments that still show: the writer, and for a reply also the writer of the comment it is under, is the workout's
    owner or currently their friend. Like Kudos, rows stay after an unfriend. Callers must also only ask about workouts
    the viewer may see.
    """
    return WorkoutComment.objects.filter(_may_see('user')).filter(Q(parent=None) | _may_see('parent__user'))


def comments_to(user):
    """What others wrote to this user (or id): on their own workouts, and replies to them where they can still see it."""
    to_them = Q(workout__user=user) | (Q(reply_to_user=user) & _may_see('reply_to_user'))
    return visible_comments().filter(to_them).exclude(user=user)


def _for_viewer(comments, viewer):
    """With what CommentSerializer needs. Likes count like comments: while the giver may see the workout."""
    likes = CommentLike.objects.filter(_may_see('user', 'comment__workout__user'), comment=OuterRef('pk'))
    like_count = likes.values('comment').annotate(count=Count('id')).values('count')
    return comments.select_related('user', 'workout', 'reply_to_user').annotate(
        like_count=Coalesce(Subquery(like_count), 0),
        liked_by_me=Exists(likes.filter(user=viewer)),
        names_reply_to=ExpressionWrapper(_may_see('reply_to_user'), output_field=BooleanField()),
    )


def _locked(comments):
    """
    The one comment, until the transaction ends: nobody deletes it while a reply or like is added, or the reverse.
    Its replies are not locked: whoever deletes them with it calls `lock_comments` too.
    """
    return comments.select_for_update(of=('self',)).first()


def lock_comments(**which):
    """Before a delete that takes these comments along, so no like is added meanwhile. By id: a comment, then its replies."""
    list(WorkoutComment.objects.select_for_update().filter(**which).order_by('id'))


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
        return _for_viewer(visible_comments().filter(workout=workout), viewer)

    @staticmethod
    def post(viewer, workout_id, text, client_id, reply_to=None):
        """
        Returns (comment, created). Sending the same `client_id` again gives the comment it made the first time.
        `reply_to` is the id of the comment it answers; a reply to a reply goes under the same top comment.
        Raises CommentError: 429 past MAX_COMMENTS_PER_MINUTE, 404 when there is no such comment to answer (any more).
        """
        workout = _visible_workout(viewer, workout_id)
        if workout is None:
            return None
        try:
            with transaction.atomic():
                # One post at a time per user, so two at once can't both be the last one allowed
                User.objects.select_for_update(no_key=True).get(pk=viewer.pk)
                sent_before = (
                    _for_viewer(WorkoutComment.objects, viewer).filter(user=viewer, client_id=client_id).first()
                )
                if sent_before is not None:
                    if sent_before.workout_id != workout.id:
                        raise CommentError(409, 'client_id_used', 'This comment was sent to another workout.')
                    return sent_before, False
                answered = top = None
                if reply_to is not None:
                    answered = visible_comments().filter(workout=workout, id=reply_to).first()
                    top = answered and _locked(WorkoutComment.objects.filter(id=answered.parent_id or answered.id))
                    if top is None:
                        raise CommentError(404, 'comment_gone', 'This comment is no longer there.')
                a_minute_ago = timezone.now() - timedelta(minutes=1)
                recent = WorkoutComment.objects.filter(user=viewer, created_at__gt=a_minute_ago).count()
                if recent >= MAX_COMMENTS_PER_MINUTE:
                    raise CommentError(429, 'too_many_comments',
                                       "That's a lot of comments at once. Try again in a minute.")
                comment = WorkoutComment.objects.create(
                    user=viewer, workout=workout, text=text, client_id=client_id,
                    parent=top, reply_to_user=answered and answered.user,
                )
                notify_comment(comment)
                return _for_viewer(WorkoutComment.objects, viewer).get(pk=comment.pk), True
        except IntegrityError:
            return None  # the workout was deleted meanwhile

    @staticmethod
    def delete(viewer, workout_id, comment_id):
        """One's own comment, or any on one's own workout, with its replies. Returns True when it is deleted."""
        workout = _visible_workout(viewer, workout_id)
        if workout is None:
            return None
        comments = visible_comments().filter(workout=workout, id=comment_id)
        if workout.user_id != viewer.pk:
            comments = comments.filter(user=viewer)
        with transaction.atomic():
            comment = _locked(comments)
            if comment is None:
                return None
            lock_comments(parent=comment)
            comment.delete()
        return True

    @staticmethod
    def like(viewer, workout_id, comment_id, liked):
        """Gives or takes back the viewer's like. Returns the comment. Raises CommentError(400) on one's own."""
        workout = _visible_workout(viewer, workout_id)
        if workout is None:
            return None
        with transaction.atomic():
            comment = _locked(visible_comments().filter(workout=workout, id=comment_id))
            if comment is None:
                return None
            if comment.user_id == viewer.pk:
                raise CommentError(400, 'own_comment', "You can't like your own comment.")
            if liked:
                CommentLike.objects.get_or_create(user=viewer, comment=comment)
            else:
                CommentLike.objects.filter(user=viewer, comment=comment).delete()
            return _for_viewer(WorkoutComment.objects, viewer).get(pk=comment.pk)

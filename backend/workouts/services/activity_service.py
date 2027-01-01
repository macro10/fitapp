"""The Activity sheet behind the bell on the Friends tab: what friends did that concerns the user."""
from collections import defaultdict
from datetime import timedelta

from django.db.models import Count, F, Max, Window
from django.db.models.functions import RowNumber
from django.utils import timezone

from .comment_service import comments_to
from .feed_service import visible_kudos
from .social_badge_service import news_since, social_seen_at

ACTIVITY_DAYS = 30
ACTIVITY_ITEMS = 50
PEOPLE_PER_ITEM = 3
TEXT_LENGTH = 100


def _reactions(user, since):
    """One per own workout that got a Reaction since then, with all Reactions on it that still count."""
    received = visible_kudos().filter(workout__user=user)
    groups = list(
        received.values('workout_id', 'workout__name', 'workout__workout_day')
        .annotate(count=Count('id'), newest=Max('created_at'))
        .filter(newest__gte=since)
        .order_by('-newest', '-workout_id')[:ACTIVITY_ITEMS]
    )
    newest_people = (
        received.filter(workout_id__in=[group['workout_id'] for group in groups])
        .annotate(place=Window(
            RowNumber(), partition_by=F('workout_id'), order_by=[F('created_at').desc(), F('id').desc()],
        ))
        .filter(place__lte=PEOPLE_PER_ITEM)
        .select_related('user')
        .order_by('workout_id', 'place')
    )
    people = defaultdict(list)
    for kudos in newest_people:
        people[kudos.workout_id].append({'user': kudos.user, 'kind': kudos.kind})
    return [
        {
            'kind': 'reaction',
            'workout': {
                'id': group['workout_id'],
                'name': group['workout__name'],
                'workout_day': group['workout__workout_day'],
            },
            'people': people[group['workout_id']],
            'count': group['count'],
            'created_at': group['newest'],
        }
        for group in groups
    ]


def _comments(user, since):
    """Others' comments on the user's workouts, and answers to the user wherever they may still see them."""
    rows = (
        comments_to(user).filter(created_at__gte=since)
        .select_related('user', 'workout')
        .order_by('-created_at', '-id')[:ACTIVITY_ITEMS]
    )
    items = []
    for comment in rows:
        item = {
            'kind': 'comment',
            'workout': {
                'id': comment.workout_id,
                'name': comment.workout.name,
                'workout_day': comment.workout.workout_day,
            },
            'user': comment.user,
            'text': comment.text[:TEXT_LENGTH],
            'comment_id': comment.id,
            'created_at': comment.created_at,
        }
        if comment.reply_to_user_id == user.id:
            item.update(kind='reply', on_own=comment.workout.user_id == user.id)
        items.append(item)
    return items


def activity(user):
    """
    `{items, unseen, as_of}`: the newest 50 of the last 30 days, and how much news the badge counts (which has neither
    limit). `as_of`: news from before then is in here, for mark_seen. Users are User objects; the view gives them their public shape.
    """
    as_of = timezone.now()  # before the queries: news coming in meanwhile stays new
    since = as_of - timedelta(days=ACTIVITY_DAYS)
    seen_at = social_seen_at(user)
    items = _reactions(user, since) + _comments(user, since)
    items.sort(key=lambda item: item['created_at'], reverse=True)
    items = items[:ACTIVITY_ITEMS]
    for item in items:
        item['new'] = seen_at is None or item['created_at'] > seen_at
    return {'items': items, 'unseen': sum(news_since(user, seen_at).values()), 'as_of': as_of}

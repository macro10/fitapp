"""The friends row above the Feed: the viewer and their friends, each with the fresh workouts their story plays."""
from collections import defaultdict
from datetime import date

from django.contrib.auth.models import User
from django.db.models import OuterRef, Subquery
from django.utils import timezone

from ..models import Workout
from .feed_service import FRESH_FOR, FeedService, is_fresh

MAX_PEOPLE = 50  # the viewer included
MAX_ITEMS = 5  # per person, the newest


def stories(viewer, friend_ids):
    """
    [{user, latest_day, items}]: the viewer, then friends with fresh workouts (newest first), then the others by latest
    Workout Day, never trained last. `items`: the fresh workouts as the Feed shows them (see FeedService.items), in the
    order they were saved, so that the last one is always what is new. `friend_ids`: FriendshipService.friend_ids(viewer).
    """
    latest = Workout.objects.filter(user=OuterRef('pk')).order_by('-workout_day').values('workout_day')[:1]
    people = list(
        User.objects.filter(id__in={viewer.pk, *friend_ids})
        .only('id', 'username').annotate(latest_day=Subquery(latest)).order_by('username')
    )
    fresh = _fresh_by_owner([p.id for p in people])

    def rank(person):
        newest = fresh[person.id][-1] if person.id in fresh else None
        return (person.id == viewer.pk, newest is not None, (newest.saved_at, newest.id) if newest else (),
                person.latest_day or date.min)

    people = sorted(people, key=rank, reverse=True)[:MAX_PEOPLE]
    shown = [w.id for p in people for w in fresh.get(p.id, [])[-MAX_ITEMS:]]
    items = defaultdict(list)
    for workout in FeedService.items(viewer, Workout.objects.filter(id__in=shown).order_by('saved_at', 'id'), friend_ids):
        items[workout.user_id].append(workout)
    return [{'user': p, 'latest_day': p.latest_day, 'items': items[p.id]} for p in people]


def _fresh_by_owner(owner_ids):
    """{user_id: [their fresh workouts (see is_fresh), in the order saved]}, only for those who have one."""
    now = timezone.now()
    candidates = (
        Workout.objects
        .filter(user_id__in=owner_ids, saved_at__gt=now - FRESH_FOR)
        .only('id', 'user_id', 'saved_at', 'workout_day').order_by('saved_at', 'id')
    )
    fresh = defaultdict(list)
    for workout in candidates:
        if is_fresh(workout, now):
            fresh[workout.user_id].append(workout)
    return fresh

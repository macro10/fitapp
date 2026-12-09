from django.db.models import Count, IntegerField, Q, Sum
from django.db.models.functions import Coalesce

from ..models import Friendship, Workout
from .friendship_service import is_self_or_friend, visible_owner_ids

FEED_PAGE_SIZE = 20
FEED_MAX_PAGE = 100_000  # keeps the offset in range of any DB integer


class FeedService:
    @staticmethod
    def page(viewer, page_number):
        """
        One Feed page (1-based): the viewer's and their friends' saved workouts, all history,
        newest first (date, then id). Returns (workouts, has_next).
        """
        start = (page_number - 1) * FEED_PAGE_SIZE
        qs = (
            Workout.objects.filter(user_id__in=visible_owner_ids(viewer))
            .select_related('user')
            .annotate(
                exercise_count=Count('performed_exercises'),
                total_sets=Coalesce(Sum('performed_exercises__sets'), 0, output_field=IntegerField()),
                cardio_total_sec=Coalesce(
                    Sum('performed_exercises__duration_sec'), 0, output_field=IntegerField(),
                ),
            )
            .order_by('-date', '-id')
        )
        rows = list(qs[start:start + FEED_PAGE_SIZE + 1])
        return rows[:FEED_PAGE_SIZE], len(rows) > FEED_PAGE_SIZE

    @staticmethod
    def has_friends(viewer):
        return Friendship.objects.filter(Q(user_low=viewer) | Q(user_high=viewer)).exists()

    @staticmethod
    def workout(viewer, workout_id):
        """A whole workout the viewer may see (own or a friend's, ADR 0004), else None (callers answer 404)."""
        workout = (
            Workout.objects.select_related('user')
            .prefetch_related('performed_exercises__exercise')
            .filter(id=workout_id)
            .first()
        )
        if workout is None or not is_self_or_friend(viewer, workout.user):
            return None
        return workout

"""A friend's page: their last weeks in trained days. Only for a current friend; their workouts come from the Feed."""
from datetime import timedelta

from ..models import Workout
from .friendship_service import FriendshipService
from .habit_goal_service import WEEK, days_by_week, monday_of

PAGE_WEEKS = 4


class FriendPageService:
    @staticmethod
    def page(viewer, user_id, today):
        """`{user, weeks: [{starts_on, trained_days}]}`, oldest first, up to the week of `today`; None unless a friend (404)."""
        friend = FriendshipService.friend(viewer, user_id)
        if friend is None:
            return None
        this_monday = monday_of(today)
        mondays = [this_monday - ago * WEEK for ago in reversed(range(PAGE_WEEKS))]
        trained = days_by_week(
            Workout.objects.filter(user=friend, workout_day__range=(mondays[0], this_monday + timedelta(days=6)))
            .values_list('workout_day', flat=True).distinct())
        return {
            'user': friend,
            'weeks': [{'starts_on': monday, 'trained_days': sorted(trained[monday])} for monday in mondays],
        }

from collections import defaultdict
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Min

from ..models import HabitGoal, Workout

WEEK = timedelta(days=7)
SUGGESTION_WEEKS = 8


# --- Week logic: pure functions. A week is named by its Monday. ---

def monday_of(day):
    return day - timedelta(days=day.weekday())


def target_for_week(goals, monday):
    """Days per week aimed for in that week, or None without a goal. `goals`: the user's rows, oldest first."""
    target = None
    for goal in goals:
        if goal.starts_on <= monday:
            target = goal.days_per_week
    return target


def days_by_week(workout_days):
    """{monday: {distinct Workout Days}}; a week without any is an empty set."""
    weeks = defaultdict(set)
    for day in workout_days:
        weeks[monday_of(day)].add(day)
    return weeks


def week_status(target, trained, monday, today):
    """
    Week Status: 'done' | 'on_track' | 'last_chance' (a day was skipped and every remaining one is needed) |
    'missed', or None without a target. `trained`: that week's Workout Days. Remaining days: today and later ones,
    if not yet trained; skipped: earlier ones.
    """
    if target is None:
        return None
    needed = target - len(trained)
    if needed <= 0:
        return 'done'
    untrained = {monday + timedelta(days=i) for i in range(7)} - set(trained)
    remaining = sum(day >= today for day in untrained)
    if needed > remaining:
        return 'missed'
    skipped = len(untrained) > remaining
    return 'last_chance' if skipped and needed == remaining else 'on_track'


def suggested_target(weeks, first_day, monday):
    """
    Average Workout Days per week (1-7, half rounds up) over the 8 whole weeks before `monday`, empty ones
    included, but none before the user's first workout. None without a whole week of history.
    """
    if first_day is None:
        return None
    start = max(monday - SUGGESTION_WEEKS * WEEK, monday_of(first_day))
    count = (monday - start) // WEEK
    if count <= 0:
        return None
    days = sum(len(weeks[start + i * WEEK]) for i in range(count))
    return max(1, int(days / count + 0.5))


class HabitGoalService:
    @staticmethod
    def overview(user, today):
        """The user's Habit Goal, its pending change, and this week against it."""
        monday = monday_of(today)
        goals = list(HabitGoal.objects.filter(user=user))
        target = target_for_week(goals, monday)
        pending = next((goal for goal in goals if goal.starts_on > monday), None)

        workouts = Workout.objects.filter(user=user)
        first_day = workouts.aggregate(first=Min('workout_day'))['first']
        recent = (monday - SUGGESTION_WEEKS * WEEK, monday + timedelta(days=6))
        weeks = days_by_week(workouts.filter(workout_day__range=recent).values_list('workout_day', flat=True))
        trained = weeks[monday]
        return {
            'days_per_week': target,
            'pending': pending and {'days_per_week': pending.days_per_week, 'starts_on': pending.starts_on},
            'week': {
                'starts_on': monday,
                'workout_days': sorted(trained),
                'done': len(trained),
                'status': week_status(target, trained, monday, today),
            },
            'suggested_days_per_week': suggested_target(weeks, first_day, monday),
        }

    @staticmethod
    @transaction.atomic
    def set_goal(user, days_per_week, today):
        """
        Aim for `days_per_week` (None = no goal) from next Monday, or from this week if it has no goal yet.
        During the week the user's very first goal starts, a change corrects that goal at once.
        Replaces a pending change; the value already in effect only drops it.
        """
        User.objects.select_for_update().get(pk=user.pk)  # one change at a time
        goals = HabitGoal.objects.filter(user=user)
        monday = monday_of(today)
        current = target_for_week(goals, monday)
        goals.filter(starts_on__gt=monday).delete()
        if days_per_week == current:
            return
        first = goals.first()
        correcting = first is not None and first.starts_on == monday
        if correcting and days_per_week is None:
            first.delete()
            return
        HabitGoal.objects.update_or_create(
            user=user, starts_on=monday if current is None or correcting else monday + WEEK,
            defaults={'days_per_week': days_per_week},
        )

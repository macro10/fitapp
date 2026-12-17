from collections import defaultdict
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Min
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from ..exceptions.exceptions import BreakOverError
from ..models import Break, HabitGoal, Workout

WEEK = timedelta(days=7)
SUGGESTION_WEEKS = 8
RECENT_WEEKS = 12
MAX_WEEKS_AHEAD = 52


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


def first_goal_week(goals):
    return next((goal.starts_on for goal in goals if goal.days_per_week is not None), None)


def is_break_week(breaks, monday):
    return any(brk.starts_on <= monday <= brk.ends_on for brk in breaks)


def streak_over(weeks_met):
    """
    `{current, longest, forgiven}` over counted weeks, oldest first: was each one met? One miss in any four is
    forgiven. Leave out a running week that isn't met yet: it is no miss.
    """
    current = longest = forgiven = 0
    for i, met in enumerate(weeks_met):
        if met:
            current += 1
            longest = max(longest, current)
        elif False in weeks_met[max(0, i - 3):i]:
            current = forgiven = 0
        elif current:
            forgiven += 1
    return {'current': current, 'longest': longest, 'forgiven': forgiven}


def streak(goals, breaks, weeks, this_monday):
    """
    The Streak up to the week of `this_monday`, or None before the first Habit Goal. `weeks`: see days_by_week.
    Weeks without a goal and Break weeks are skipped: they are not among the three looked back on either.
    """
    first = first_goal_week(goals)
    if first is None or first > this_monday:
        return None
    counted = []  # (monday, was the goal met?)
    for i in range((this_monday - first) // WEEK + 1):
        monday = first + i * WEEK
        target = target_for_week(goals, monday)
        if target is None or is_break_week(breaks, monday):
            continue
        met = len(weeks[monday]) >= target
        if not met and (monday == this_monday or target_for_week(goals, monday - WEEK) is None):
            continue  # never a miss: this week isn't over, and a goal may start late in its first week
        counted.append((monday, met))
    recent = [met for monday, met in counted if monday < this_monday][-RECENT_WEEKS:]
    return {
        **streak_over([met for _, met in counted]),
        'recent': {'met': sum(recent), 'of': len(recent)},
    }


class HabitGoalService:
    @staticmethod
    def overview(user, today):
        """The user's Habit Goal, its pending change, this week against it, the Streak and the Break."""
        monday = monday_of(today)
        goals = list(HabitGoal.objects.filter(user=user))
        target = target_for_week(goals, monday)
        pending = next((goal for goal in goals if goal.starts_on > monday), None)
        breaks = list(Break.objects.filter(user=user))
        next_break = next((brk for brk in breaks if brk.ends_on > monday), None)

        workouts = Workout.objects.filter(user=user)
        first_day = workouts.aggregate(first=Min('workout_day'))['first']
        suggestion_start = monday - SUGGESTION_WEEKS * WEEK
        needed = (min(first_goal_week(goals) or monday, suggestion_start), monday + timedelta(days=6))
        weeks = days_by_week(
            workouts.filter(workout_day__range=needed).values_list('workout_day', flat=True).distinct())
        trained = weeks[monday]
        return {
            'days_per_week': target,
            'pending': pending and {'days_per_week': pending.days_per_week, 'starts_on': pending.starts_on},
            'week': {
                'starts_on': monday,
                'workout_days': sorted(trained),
                'done': len(trained),
                'status': 'break' if is_break_week(breaks, monday) else week_status(target, trained, monday, today),
            },
            'streak': streak(goals, breaks, weeks, monday),
            'break': next_break and {
                'id': next_break.id, 'starts_on': next_break.starts_on, 'ends_on': next_break.ends_on,
                'weeks': next_break.weeks,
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
        _lock(user)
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


class BreakService:
    """Plans, changes and cancels Breaks. Weeks of a Break that have passed stay as they were."""

    @staticmethod
    @transaction.atomic
    def plan(user, starts_on, weeks, today):
        _lock(user)
        monday = monday_of(today)
        if starts_on > monday + MAX_WEEKS_AHEAD * WEEK:
            raise ValidationError({'starts_on': ['A Break can start at most a year from now.']})
        if starts_on != monday_of(starts_on):
            raise ValidationError({'starts_on': ['A Break starts on a Monday.']})
        if starts_on < monday:
            raise ValidationError({'starts_on': ['A Break can start this week or later.']})
        planned = Break(user=user, starts_on=starts_on, weeks=weeks)
        _check_room(planned, 'starts_on')
        planned.save()

    @staticmethod
    @transaction.atomic
    def change_length(user, break_id, weeks, today):
        brk, passed = _open_break(user, break_id, today)
        if weeks < passed:
            raise ValidationError({'weeks': [f'{passed} weeks of this Break have already passed.']})
        brk.weeks = weeks
        _check_room(brk, 'weeks')
        brk.save()

    @staticmethod
    @transaction.atomic
    def cancel(user, break_id, today):
        """Drops a planned Break; ends a running one, so that this week counts again."""
        brk, passed = _open_break(user, break_id, today)
        if passed:
            brk.weeks = passed
            brk.save()
        else:
            brk.delete()


def _lock(user):
    """One change at a time per user, for the rest of the transaction."""
    User.objects.select_for_update().get(pk=user.pk)


def _open_break(user, break_id, today):
    """(the user's Break, how many of its weeks have passed); refused once it is over."""
    _lock(user)
    brk = get_object_or_404(Break, pk=break_id, user=user)
    if brk.ends_on < today:
        raise BreakOverError()
    return brk, max(0, (monday_of(today) - brk.starts_on) // WEEK)


def _check_room(brk, field):
    """At least one week between Breaks, so that they can't be chained."""
    for other in Break.objects.filter(user=brk.user).exclude(pk=brk.pk):
        if brk.starts_on <= other.ends_on + WEEK and other.starts_on <= brk.ends_on + WEEK:
            start, end = (f'{day:%b} {day.day}' for day in (other.starts_on, other.ends_on))
            raise ValidationError({
                field: [f'You have a Break from {start} to {end}. Leave at least one week between Breaks.']})

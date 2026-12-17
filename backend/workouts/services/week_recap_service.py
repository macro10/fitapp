"""Your week: what a Monday-to-Sunday week added up to, by Workout Day (ADR 0005). Computed on read, never stored.

It only tells what was done: a usual week above this one, a missed Habit Goal or a lost Streak is left out.
"""
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Min, Prefetch

from ..models import Break, HabitGoal, PerformedExercise, UserProfile, Workout
from .crew_service import CrewService
from .feed_service import own_records
from .habit_goal_service import (
    WEEK, days_by_week, first_goal_week, is_break_week, monday_of, streak, target_for_week, week_status,
)
from .muscle_balance_service import shown_usual, trained_groups, weeks_of_history
from .performed_exercise_service import volume_lb
from .strength_goal_service import StrengthGoalService

MAX_RECAPS = 26
SHOWN_RECORDS = 5
SUNDAY = 6


def _is_finished(monday, today):
    return monday + WEEK <= today


def _totals(workouts):
    rows = [pe for workout in workouts for pe in workout.performed_exercises.all()]
    return {
        'trained_days': len({workout.workout_day for workout in workouts}),
        'workouts': len(workouts),
        'sets': sum(pe.sets for pe in rows),
        'volume': round(sum(volume_lb(pe) for pe in rows), 2),
        'cardio_seconds': sum(pe.duration_sec or 0 for pe in rows),
    }


def _beside_usual(totals, before, weeks):
    """{name: {value, usual}}. `usual`: the average over the `weeks` before, None without a whole week of history
    and when this week is below it."""
    result = {}
    for name, value in totals.items():
        usual = shown_usual(before[name] / weeks) if weeks else None
        result[name] = {'value': value, 'usual': usual if usual is not None and usual <= value else None}
    return result


def _workouts_between(user, start, end):
    """The user's workouts from `start` up to but not on `end`, with what they hold."""
    rows = PerformedExercise.objects.select_related('exercise').defer(
        'exercise__instructions', 'exercise__images', 'exercise__primaryMuscles')
    return list(
        Workout.objects.filter(user=user, workout_day__gte=start, workout_day__lt=end)
        .order_by('date', 'id').prefetch_related(Prefetch('performed_exercises', queryset=rows)))


def _habit(user, monday, today):
    """(Habit Goal met that week, the Streak it made longer), each None otherwise."""
    goals = list(HabitGoal.objects.filter(user=user))
    breaks = list(Break.objects.filter(user=user))
    days = Workout.objects.filter(
        user=user, workout_day__gte=min(first_goal_week(goals) or monday, monday), workout_day__lt=monday + WEEK)
    weeks = days_by_week(days.values_list('workout_day', flat=True).distinct())
    target = target_for_week(goals, monday)
    if is_break_week(breaks, monday) or week_status(target, weeks[monday], monday, today) != 'done':
        return None, None
    # a week that meets the goal always adds one to the Streak
    return {'days_per_week': target}, {'current': streak(goals, breaks, weeks, monday)['current']}


def _goals_reached(user, monday):
    return [
        {
            'id': goal.id,
            'exercise_id': goal.exercise_id,
            'exercise_name': goal.exercise.name,
            'weight': float(goal.weight),
            'weight_unit': goal.weight_unit,
            'reps': goal.reps,
            'is_bodyweight': goal.exercise.body_weight_share is not None,
            'reached_on': goal.reached_on,
        }
        for goal in StrengthGoalService.get_reached_goals(user).filter(
            reached_on__gte=monday, reached_on__lt=monday + WEEK)
    ]


def _lead(records, goals_reached, habit_goal, streak_now, trained_days):
    """The best thing of the week. The Streak only grows in a week that met the Habit Goal, so it comes with it."""
    if records:
        return {'kind': 'record', 'record': records[0]}
    if goals_reached:
        return {'kind': 'goal_reached', 'goal': goals_reached[0]}
    if habit_goal:
        return {'kind': 'habit_goal', **habit_goal, 'streak': streak_now['current']}
    return {'kind': 'days', 'trained_days': trained_days}


class WeekRecapService:
    @staticmethod
    def recent(user, today):
        """The newest weeks with a workout, the running one included, newest first."""
        per_day = (
            Workout.objects.filter(user=user, workout_day__lt=monday_of(today) + WEEK)
            .order_by('-workout_day').values_list('workout_day').annotate(Count('id')))
        recaps = []
        for day, count in per_day:
            monday = monday_of(day)
            if not recaps or recaps[-1]['starts_on'] != monday:
                if len(recaps) == MAX_RECAPS:
                    break
                recaps.append({'starts_on': monday, 'finished': _is_finished(monday, today),
                               'trained_days': 0, 'workouts': 0})
            recaps[-1]['trained_days'] += 1
            recaps[-1]['workouts'] += count
        return recaps

    @staticmethod
    def recap(user, monday, today):
        """The week that starts on `monday`, or None when it has no workout or hasn't begun."""
        week = WeekRecapService._own_week(user, monday, today)
        return week and {**week, 'crew': CrewService.week_of(user, monday, today)}

    @staticmethod
    def _own_week(user, monday, today):
        if monday > today:
            return None
        first_day = Workout.objects.filter(user=user).aggregate(first=Min('workout_day'))['first']
        weeks = weeks_of_history(first_day, monday)
        workouts = _workouts_between(user, monday - weeks * WEEK, monday + WEEK)
        in_week = [w for w in workouts if w.workout_day >= monday]
        if not in_week:
            return None
        totals = _totals(in_week)
        before = _totals([w for w in workouts if w.workout_day < monday])
        records = own_records(user, in_week)
        goals_reached = _goals_reached(user, monday)
        habit_goal, streak_now = _habit(user, monday, today)
        return {
            'starts_on': monday,
            'ends_on': monday + timedelta(days=6),
            'finished': _is_finished(monday, today),
            'lead': _lead(records, goals_reached, habit_goal, streak_now, totals['trained_days']),
            'workout_days': sorted({w.workout_day for w in in_week}),
            **_beside_usual(totals, before, weeks),
            'records': records[:SHOWN_RECORDS],
            'more_records': max(0, len(records) - SHOWN_RECORDS),
            'goals_reached': goals_reached,
            'habit_goal': habit_goal,
            'streak': streak_now,
            'trained_groups': trained_groups([pe for w in in_week for pe in w.performed_exercises.all()]),
        }

    @staticmethod
    def card(user, today):
        """Home's card: on Sunday for the running week, on Monday for the last one, until it's put away."""
        if today.weekday() == SUNDAY:
            monday = monday_of(today)
        elif today.weekday() == 0:
            monday = today - WEEK
        else:
            return None
        if UserProfile.objects.filter(user=user, recap_dismissed_week__gte=monday).exists():
            return None
        recap = WeekRecapService._own_week(user, monday, today)
        return recap and {
            'starts_on': monday,
            'finished': recap['finished'],
            'lead': recap['lead'],
            'trained_days': recap['trained_days']['value'],
        }

    @staticmethod
    @transaction.atomic
    def dismiss(user, monday, today):
        """Put the card of that week away; an older one never brings a newer one back. False: it hasn't begun."""
        if monday > today:
            return False
        UserProfile.objects.get_or_create(user=user)
        profile = UserProfile.objects.select_for_update().get(user=user)
        if profile.recap_dismissed_week is None or profile.recap_dismissed_week < monday:
            profile.recap_dismissed_week = monday
            profile.save(update_fields=['recap_dismissed_week'])
        return True

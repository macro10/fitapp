"""Next Step: at most one suggestion on Progress, the first that applies in a fixed order, with "Not now".

A topic ('habit' | 'lift:<exercise id>' | 'muscle:<group>') is what "Not now" hides. The rules for each
suggestion live in the services it comes from; the wording lives in the frontend.
"""
import re
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Max, Q
from rest_framework.exceptions import ValidationError

from ..models import Break, Exercise, NextStepDismissal, PerformedExercise
from .habit_goal_service import WEEK, HabitGoalService, is_break_week, monday_of
from .muscle_balance_service import MUSCLE_GROUPS, MuscleBalanceService
from .strength_goal_service import StrengthGoalService

HIDDEN_DAYS = 14
MAX_DISMISSALS = 3
UNTRAINED_DAYS = 14
HABIT_DAYS_LEFT = 2  # earlier in the week a planned rest day would already look like a problem


# --- Pure functions ---

def is_silent(dismissals, today):
    """After a "Not now" nothing is suggested for the rest of that day."""
    return any(d.last_dismissed_on >= today for d in dismissals)


def is_hidden(dismissal, today):
    """`dismissal`: the topic's row or None. A count of 0 was cleared by a new Strength Goal."""
    if dismissal is None or dismissal.count == 0:
        return False
    return (dismissal.count >= MAX_DISMISSALS
            or today - dismissal.last_dismissed_on < timedelta(days=HIDDEN_DAYS))


def choose(steps, dismissals, today):
    """The first of `steps` (in order; may be lazy) whose topic isn't hidden, or None."""
    by_topic = {d.topic: d for d in dismissals}
    return next((step for step in steps if not is_hidden(by_topic.get(step['topic']), today)), None)


def habit_steps(overview, today):
    """
    `overview`: HabitGoalService.overview. Only the last days of a week at Last Chance, and not once today is
    trained: a second workout on one day wouldn't count, and there is nothing left to do until tomorrow.
    """
    week = overview['week']
    if week['status'] != 'last_chance' or today in week['workout_days']:
        return
    days_left = overview['days_per_week'] - week['done']  # at Last Chance every remaining day is needed
    if days_left <= HABIT_DAYS_LEFT:
        yield {'kind': 'habit', 'topic': 'habit', 'days_left': days_left}


def lift_steps(goals, progress, last_trained, today):
    """
    Goals oldest first, whose exercise is untrained for 14 days or Stalled. Untrained goes first: "holding
    steady" would be odd about a lift not done lately. Never for Falling, which would read as criticism.
    `progress`: StrengthGoalService.progress; `last_trained`: {exercise id: Workout Day}.
    """
    for goal in goals:
        last = last_trained.get(goal.exercise_id)
        if last is None:
            continue
        days_since = (today - last).days
        if days_since >= UNTRAINED_DAYS:
            reason = 'untrained'
        elif progress[goal.id]['trend'] == 'stalled':
            reason = 'stalled'
        else:
            continue
        exercise, best = goal.exercise, progress[goal.id]['best']
        # A best older than the trend's 12 weeks is not where the lift is holding now
        if reason == 'stalled' and best and best['value'] > max(p['value'] for p in progress[goal.id]['points']):
            best = None
        yield {
            'kind': 'lift',
            'topic': NextStepDismissal.lift_topic(exercise.id),
            'reason': reason,
            'exercise': {
                'id': exercise.id, 'name': exercise.name, 'category': exercise.category,
                'body_weight_share': exercise.body_weight_share,
            },
            'best': best,
            'last_trained': last,
            'days_since': days_since,
        }


def muscle_steps(groups):
    """
    `groups`: MuscleBalanceService.overview. Neglected groups trained as a main muscle before, longest ago first.
    Without any usual sets the user has moved on from that group: not ours to bring up.
    """
    neglected = [g for g in groups if g['state'] == 'less' and g['days_since'] is not None and g['usual_sets']]
    for group in sorted(neglected, key=lambda g: -g['days_since']):
        facts = ('muscle_group', 'last_trained', 'days_since', 'recent_sets', 'usual_sets')
        yield {'kind': 'muscle', 'topic': f"muscle:{group['muscle_group']}", **{name: group[name] for name in facts}}


# --- Service ---

def _steps(user, today):
    """Every suggestion that applies, in order. Lazy: a later kind is only queried when the earlier ones gave none."""
    overview = HabitGoalService.overview(user, today)
    if overview['week']['status'] == 'break':
        return  # time off: nothing to point out
    yield from habit_steps(overview, today)
    if is_break_week(Break.objects.filter(user=user), monday_of(today) - WEEK):
        return  # just back: the time off explains what went untrained
    goals = list(StrengthGoalService.get_active_goals(user))
    if goals:
        last_trained = dict(
            PerformedExercise.objects
            .filter(workout__user=user, workout__workout_day__lte=today, sets__gt=0,
                    exercise_id__in=[g.exercise_id for g in goals])
            .order_by().values_list('exercise_id').annotate(last=Max('workout__workout_day')))
        yield from lift_steps(goals, StrengthGoalService.progress(user, goals, today), last_trained, today)
    yield from muscle_steps(MuscleBalanceService.overview(user, today))


def _is_topic(user, topic):
    if topic == 'habit' or topic in {f'muscle:{group}' for group in MUSCLE_GROUPS}:
        return True
    lift = re.fullmatch(r'lift:([1-9][0-9]{0,17})', topic)
    return bool(lift) and Exercise.objects.filter(
        Q(is_custom=False) | Q(owner=user), pk=int(lift[1])).exists()


class NextStepService:
    @staticmethod
    def get(user, today):
        dismissals = list(NextStepDismissal.objects.filter(user=user))
        if is_silent(dismissals, today):
            return None
        return choose(_steps(user, today), dismissals, today)

    @staticmethod
    @transaction.atomic
    def dismiss(user, topic, today):
        """"Not now". Counts once a day, so a double tap is one."""
        if not _is_topic(user, topic):
            raise ValidationError({'topic': ['Unknown topic.']})
        User.objects.select_for_update().get(pk=user.pk)  # one at a time, also against a new Strength Goal
        dismissal, created = NextStepDismissal.objects.get_or_create(
            user=user, topic=topic, defaults={'count': 1, 'last_dismissed_on': today})
        if not created and dismissal.last_dismissed_on < today:
            dismissal.count += 1
            dismissal.last_dismissed_on = today
            dismissal.save()

"""Strength Goals: the limit, the "already lifted" refusal, progress, and which workout reached one.

Progress runs from the best Estimated 1RM when the goal was set to the target's, both in lb. A goal set with
no best starts at the exercise's first workout instead, so its bar also begins empty.

A Bodyweight Exercise's loads are only comparable when all of them count body weight or none do: with a body
weight on the goal only sets that have one count, without it every set counts its added weight alone.
"""
from collections import defaultdict
from copy import copy

from django.contrib.auth.models import User
from django.db import transaction
from django.utils import timezone

from ..models import NextStepDismissal, PerformedExercise, StrengthGoal, to_lb
from .body_weight_service import BodyWeightService
from .lift_trend_service import trend_fields
from .performed_exercise_service import snapshot_fields
from .records_service import beats_weight, compute_records, estimated_1rm, logged_sets

MAX_ACTIVE_GOALS = 3
DEFAULT_REPS = 5  # suggested without a best


class StrengthGoalError(Exception):
    """A goal refused with a message to show the user."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def meets_target(weight, unit, reps, goal):
    """Whether a logged set is at least the goal's weight and reps (added weight for a Bodyweight Exercise).

    Weights are compared as shown, like records: a 61.2 kg set meets a 135 lb goal, which reads 61.2 kg."""
    target = to_lb(float(goal.weight), goal.weight_unit)
    return reps >= goal.reps and not beats_weight(target, to_lb(weight, unit))


def _rows_by_exercise(user, goals, **filters):
    rows = defaultdict(list)
    for pe in (PerformedExercise.objects
               .filter(workout__user=user, exercise_id__in={g.exercise_id for g in goals}, **filters)
               .select_related('workout', 'exercise')):
        rows[pe.exercise_id].append(pe)
    return rows


def _records(goal, rows):
    """The exercise's records measured the way the goal is (see the module docstring)."""
    if goal.exercise.body_weight_share is not None:
        if goal.body_weight_used is not None:
            rows = [pe for pe in rows if pe.body_weight_used is not None]
        else:
            rows = [copy(pe) for pe in rows]
            for pe in rows:
                pe.body_weight_used = None
    return compute_records(rows, is_bodyweight=goal.exercise.body_weight_share is not None)


def _target_e1rm(goal):
    """The target set's Estimated 1RM in lb; None for 0 added weight with no body weight known."""
    load = to_lb(float(goal.weight), goal.weight_unit)
    if goal.body_weight_used is not None:
        body = to_lb(float(goal.body_weight_used), goal.body_weight_used_unit)
        load += goal.exercise.body_weight_share / 100 * body
    value = estimated_1rm(load, goal.reps)
    return None if value is None else round(value, 2)


def _percent(start, best, target):
    if best is None or target is None or target <= start:
        return 0
    return int(max(0, min(1, (best - start) / (target - start))) * 100)


def _lifted_sets(goal, rows):
    """(weight, unit, reps) of the logged sets as they count against the goal's target."""
    for pe in rows:
        for reps, weight, _ in logged_sets(pe):
            # As for the "added" record: next to sets with a Body Weight Used, one without may not be added weight
            if goal.body_weight_used is not None and pe.body_weight_used is None:
                weight = 0
            yield weight, pe.weight_unit, reps


def _reaches(goal, pe):
    """Whether a row reaches the goal. Its sets count as for the goal's best: none without a Body Weight Used
    when the goal has a body weight."""
    if pe.workout.saved_at <= goal.counts_from or (goal.body_weight_used is not None and pe.body_weight_used is None):
        return False
    return any(meets_target(*lifted, goal) for lifted in _lifted_sets(goal, [pe]))


def _refuse_if_lifted(goal, rows):
    if any(meets_target(*lifted, goal) for lifted in _lifted_sets(goal, rows)):
        raise StrengthGoalError(
            'already_lifted', "You've already lifted this. Pick a heavier weight or more reps.")


def _new_goal(user, today, exercise, **fields):
    """An unsaved goal with the user's body weight on `today` (Bodyweight Exercise only)."""
    entry = BodyWeightService.get_user_entries(user).filter(date__lte=today).first()
    return StrengthGoal(user=user, exercise=exercise, **fields, **snapshot_fields(exercise, entry))


class StrengthGoalService:
    @staticmethod
    def get_active_goals(user):
        return StrengthGoal.objects.filter(user=user, reached_workout=None).select_related('exercise')

    @staticmethod
    def get_reached_goals(user):
        """Reached goals, newest first."""
        return (StrengthGoal.objects.filter(user=user, reached_workout__isnull=False)
                .select_related('exercise').order_by('-reached_on', '-reached_workout_id', '-id'))

    @staticmethod
    def lock_goals(user, exercise_ids):
        """The user's goals on these exercises, locked, always in the same order. Anything that deletes or changes
        logged sets calls this before its first write: a delete clears `reached_workout` in its own order, which
        could deadlock with a workout being saved."""
        return list(StrengthGoal.objects.select_for_update(of=('self',))
                    .filter(user=user, exercise_id__in=exercise_ids).select_related('exercise'))

    @staticmethod
    @transaction.atomic
    def sync_reached(user, exercise_ids):
        """Bring the user's goals on these exercises in line with the logged sets; returns those now reached by
        a workout they weren't before. Call it in the transaction of every change to performed exercises.

        A goal keeps its workout while that still meets the target, else takes the first other one that does,
        else is active again (even as a fourth)."""
        goals = StrengthGoalService.lock_goals(user, exercise_ids)
        if not goals:
            return []
        rows = _rows_by_exercise(user, goals, workout__saved_at__gt=min(g.counts_from for g in goals))
        reached = []
        for goal in goals:
            workouts = {pe.workout_id: pe.workout for pe in rows[goal.exercise_id] if _reaches(goal, pe)}
            if goal.reached_workout_id in workouts:
                continue
            first = min(workouts.values(), key=lambda w: (w.date, w.id), default=None)
            goal.reached_workout = first
            goal.reached_on = first and first.workout_day
            goal.save(update_fields=['reached_workout', 'reached_on'])
            if first:
                reached.append(goal)
        return reached

    @staticmethod
    def progress(user, goals, today):
        """{goal id: {best, start_e1rm, target_e1rm, progress, trend, projected_month, deadline_outlook, points}}
        from the user's logged workouts (one query)."""
        if not goals:
            return {}
        rows = _rows_by_exercise(user, goals)
        result = {}
        for goal in goals:
            records = _records(goal, rows[goal.exercise_id])
            best = records['best_e1rm']
            series = [p for p in records['series'] if p['value'] is not None]  # sessions with an Est. 1RM
            start = goal.start_e1rm
            if start is None and series:
                start = series[0]['value']
            target = _target_e1rm(goal)
            points = [{'workout_day': p['workout_day'], 'value': p['value']} for p in series]
            result[goal.id] = {
                'best': best,
                'start_e1rm': start,
                'target_e1rm': target,
                'progress': _percent(start, best and best['value'], target),
                **trend_fields(points, today, target, goal.deadline),
            }
        return result

    @staticmethod
    def best_for_new_goal(user, today, exercise):
        """What the form needs before there is a goal: {best, lifted}.

        `best` is what a goal set on `today` would start from. `lifted` is the heaviest weight already lifted for
        the best's reps or more (5 without a best), {weight, weight_unit, reps} or None: a heavier target at
        those reps is never refused as already lifted, even when there are sets but no usable best."""
        goal = _new_goal(user, today, exercise)
        rows = _rows_by_exercise(user, [goal])[exercise.id]
        best = _records(goal, rows)['best_e1rm']
        reps = best['set']['reps'] if best else DEFAULT_REPS
        sets = [(weight, unit) for weight, unit, done in _lifted_sets(goal, rows) if done >= reps]
        if not sets:
            return {'best': best, 'lifted': None}
        weight, unit = max(sets, key=lambda s: to_lb(s[0], s[1]))
        return {'best': best, 'lifted': {'weight': weight, 'weight_unit': unit, 'reps': reps}}

    @staticmethod
    @transaction.atomic
    def create_goal(user, today, exercise, **fields):
        User.objects.select_for_update().get(pk=user.pk)  # two creates at once can't both be the third goal
        if StrengthGoalService.get_active_goals(user).count() >= MAX_ACTIVE_GOALS:
            raise StrengthGoalError(
                'goal_limit', 'You can have up to three strength goals. Remove one to add another.')
        goal = _new_goal(user, today, exercise, **fields)
        rows = _rows_by_exercise(user, [goal])[exercise.id]
        _refuse_if_lifted(goal, rows)
        best = _records(goal, rows)['best_e1rm']
        goal.start_e1rm = best and best['value']
        goal.save()
        # A new goal on the exercise: its Next Step may come up again (the day stays, so nothing more shows today)
        NextStepDismissal.objects.filter(
            user=user, topic=NextStepDismissal.lift_topic(exercise.id)).update(count=0)
        return goal

    @staticmethod
    @transaction.atomic
    def update_goal(goal, today, **fields):
        """Change the target or the deadline; the start stays where it was. StrengthGoal.DoesNotExist when the
        goal was removed (saving it would bring it back) or reached since it was read."""
        goal = StrengthGoal.objects.select_for_update().get(pk=goal.pk, reached_workout=None)
        target = (goal.weight, goal.weight_unit, goal.reps)
        for name, value in fields.items():
            setattr(goal, name, value)
        if (goal.weight, goal.weight_unit, goal.reps) != target:
            _refuse_if_lifted(goal, _rows_by_exercise(goal.user, [goal])[goal.exercise_id])
            goal.counts_from = timezone.now()
        goal.save()
        return goal

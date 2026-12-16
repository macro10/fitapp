"""Best lifts on Progress: each exercise's best real set, never an estimate, computed on the fly.

The best is the biggest value (weight, reps or distance) that shows; at an equal value the better tie break
(more reps, a faster pace) wins, then the earlier workout. Workouts are ordered by (date, id), as for records.
"""
from collections import defaultdict
from datetime import timedelta

from ..models import PerformedExercise, to_lb
from .performed_exercise_service import body_weight_share
from .records_service import KM_PER_UNIT, beats_weight, logged_sets

NEW_DAYS = 30
SMALL_GROUP_ROWS = 3

_FIELDS = (
    'sets', 'reps_per_set', 'weights_per_set', 'weight_unit', 'body_weight_used', 'body_weight_used_unit',
    'distance', 'distance_unit', 'duration_sec', 'workout__date', 'workout__workout_day',
    'exercise__name', 'exercise__category', 'exercise__body_weight_share',
)


def _beats_reps(reps, previous):
    return reps > previous


def _beats_distance(km, previous):
    """Further by a step that can be logged (0.01 km), so 5 km and the same run logged as 3.11 mi are a tie."""
    return km - previous > 0.009


def _best(rows, candidates, beats, today):
    """
    The best of one exercise's `rows` (oldest workout first), or None. `candidates(row)` gives (value, tie break,
    what to show). New: its value first beat the workouts before it in the last NEW_DAYS days, so more reps at
    an old weight is not new, and more reps at a new weight stays new.
    """
    def better(a, b):
        return beats(a[0], b[0]) or (not beats(b[0], a[0]) and a[1] > b[1])

    tops = {}  # workout -> its best candidate, in the rows' order
    for row in rows:
        for candidate in candidates(row):
            if row.workout not in tops or better(candidate, tops[row.workout]):
                tops[row.workout] = candidate

    best = best_day = raised_on = None
    for workout, top in tops.items():
        if best is not None and beats(top[0], best[0]):
            raised_on = workout.workout_day
        if best is None or better(top, best):
            best, best_day = top, workout.workout_day
    if best is None:
        return None
    value, tie_break, shown = best
    return {
        'shown': shown,
        'workout_day': best_day,
        'is_new': raised_on is not None and raised_on > today - timedelta(days=NEW_DAYS),
        'rank': (-value, -tie_break),
    }


def _weights(pe):
    for reps, weight, _ in logged_sets(pe):
        unit = pe.weight_unit or 'lb'
        if weight > 0 and reps >= 1:
            yield to_lb(weight, unit), reps, {'weight': weight, 'reps': reps, 'weight_unit': unit}


def _added_weights(pe):
    # Without a Body Weight Used the logged weight may be the lifter's own (as for records)
    return _weights(pe) if body_weight_share(pe) is not None else ()


def _reps(pe):
    for reps, weight, _ in logged_sets(pe):
        if reps >= 1:
            yield reps, 0, {'weight': weight, 'reps': reps, 'weight_unit': pe.weight_unit or 'lb'}


def _distances(pe):
    if pe.distance and pe.distance_unit in KM_PER_UNIT and pe.duration_sec:
        km = float(pe.distance) * KM_PER_UNIT[pe.distance_unit]
        yield km, -pe.duration_sec / km, {
            'distance': float(pe.distance), 'distance_unit': pe.distance_unit, 'duration_sec': pe.duration_sec}


def heaviest_lift(rows, today):
    """
    The Heaviest Lift in one strength exercise's `rows` (oldest workout first; not a Bodyweight Exercise):
    `{shown: the set as entered, workout_day, is_new, rank: sorts heaviest first}`, or None without a weight.
    """
    return _best(rows, _weights, beats_weight, today)


def _bodyweight_best(rows, today):
    """(kind, best): the most added weight, or the most reps when none was ever added."""
    added = _best(rows, _added_weights, beats_weight, today)
    return ('added', added) if added else ('reps', _best(rows, _reps, _beats_reps, today))


class BestLiftsService:
    @staticmethod
    def overview(user, today):
        """`{lifts, bodyweight, cardio}`, best first, one row per exercise. One query."""
        history = defaultdict(list)
        rows = (PerformedExercise.objects.filter(workout__user=user).order_by('workout__date', 'workout_id', 'id')
                .select_related('workout', 'exercise').only(*_FIELDS))
        for pe in rows:
            history[pe.exercise].append(pe)

        groups = {'lifts': [], 'bodyweight': [], 'cardio': []}  # of (sort key, row)

        def add(group, exercise, best, shown_as='set', first=0, **extra):
            if best is None:
                return
            row = {'exercise_id': exercise.id, 'exercise_name': exercise.name, **extra, shown_as: best['shown'],
                   'workout_day': best['workout_day'], 'is_new': best['is_new']}
            groups[group].append(((first, best['rank'], exercise.name.lower(), exercise.id), row))

        for exercise, rows in history.items():
            if exercise.category == 'cardio':
                add('cardio', exercise, _best(rows, _distances, _beats_distance, today), shown_as='entry')
            elif exercise.body_weight_share is not None:
                kind, best = _bodyweight_best(rows, today)
                add('bodyweight', exercise, best, first=0 if kind == 'added' else 1, kind=kind)
            else:
                add('lifts', exercise, heaviest_lift(rows, today))

        ordered = {name: [row for _, row in sorted(found, key=lambda item: item[0])]
                   for name, found in groups.items()}
        return {name: rows if name == 'lifts' else rows[:SMALL_GROUP_ROWS] for name, rows in ordered.items()}

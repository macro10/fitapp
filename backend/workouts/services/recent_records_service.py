"""The user's newest Personal Records across all exercises, computed on the fly by records_service's rules."""
from collections import defaultdict

from ..models import PerformedExercise
from .records_service import estimated_1rm, exercise_records, logged_sets

RECENT_LIMIT = 8
# One PR per exercise per workout: the first of these kinds it has
KIND_PREFERENCE = ['heaviest', 'added', 'reps', 'e1rm', 'distance', 'pace']

_FIELDS = (
    'sets', 'reps_per_set', 'weights_per_set', 'weight_unit', 'body_weight_used', 'body_weight_used_unit',
    'distance', 'distance_unit', 'duration_sec', 'workout__date', 'workout__workout_day',
    'exercise__name', 'exercise__category', 'exercise__body_weight_share',
)


def _worth_showing(exercise, rows):
    """
    A filter for the exercise's PRs. A Bodyweight Exercise's `e1rm` needs an earlier estimate that includes a
    Body Weight Used: before that the estimate covers the added weight only, so it or its gain would mislead.
    """
    if exercise.body_weight_share is None:
        return lambda pr: True
    weighed = [
        (pe.workout.date, pe.workout_id) for pe in rows
        if pe.body_weight_used is not None and any(estimated_1rm(load, reps) for reps, _, load in logged_sets(pe))
    ]
    return lambda pr: pr['kind'] != 'e1rm' or (bool(weighed) and (pr['date'], pr['workout_id']) > min(weighed))


class RecentRecordsService:
    @staticmethod
    def newest(user):
        """At most RECENT_LIMIT PRs, newest workout first, then in the workout's order. One query."""
        history = defaultdict(list)
        position = {}  # (workout, exercise) -> its first row's id
        rows = (PerformedExercise.objects.filter(workout__user=user).order_by('id')
                .select_related('workout', 'exercise').only(*_FIELDS))
        for pe in rows:
            history[pe.exercise_id].append(pe)
            position.setdefault((pe.workout_id, pe.exercise_id), pe.id)

        chosen = {}  # (workout, exercise) -> its preferred PR
        for exercise_id, rows in history.items():
            exercise = rows[0].exercise
            prs = filter(_worth_showing(exercise, rows), exercise_records(exercise, rows)['prs'])
            for pr in sorted(prs, key=lambda pr: KIND_PREFERENCE.index(pr['kind'])):
                chosen.setdefault((pr['workout_id'], exercise_id),
                                  {'exercise_id': exercise_id, 'exercise_name': exercise.name, **pr})

        in_order = sorted(chosen.items(), key=lambda item: position[item[0]])
        newest = sorted((pr for _, pr in in_order), key=lambda pr: (pr['date'], pr['workout_id']), reverse=True)
        return [{key: value for key, value in pr.items() if key != 'date'} for pr in newest[:RECENT_LIMIT]]

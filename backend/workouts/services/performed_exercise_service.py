from ..models import BodyWeightEntry, PerformedExercise, Workout, convert_weight, to_lb
from django.contrib.auth.models import User
from typing import List
from ..exceptions.exceptions import WorkoutPermissionError


# The one definition of a set's load: everything that turns a logged set into a number
# (total_volume, analytics, records) reads set weights only through these helpers.

def logged_weight(pe, index):
    """The weight logged for set `index`, as entered (in the row's `weight_unit`); 0 when missing."""
    weights = pe.weights_per_set or []
    if index >= len(weights):
        return 0
    return float(weights[index] or 0)


def body_weight_share(pe):
    """The row's Body Weight Share (10..100) when it counts body weight: a Bodyweight Exercise
    with a Body Weight Used; None otherwise (the row then counts its logged weight only)."""
    if pe.body_weight_used is None:
        return None
    exercise = getattr(pe, 'exercise', None)
    return getattr(exercise, 'body_weight_share', None)


def set_load(pe, index):
    """The load of set `index` in the row's `weight_unit`: share × Body Weight Used + added weight
    for a bodyweight row, else the logged weight."""
    share = body_weight_share(pe)
    if share is None:
        return logged_weight(pe, index)
    body = convert_weight(float(pe.body_weight_used), pe.body_weight_used_unit, pe.weight_unit)
    return share / 100 * body + logged_weight(pe, index)


def body_weight_snapshot(user, workout_day):
    """The user's latest Body Weight Entry on or before `workout_day`, or None (ADR 0003)."""
    return BodyWeightEntry.objects.filter(user=user, date__lte=workout_day).order_by('-date').first()


def snapshot_fields(exercise, entry):
    """Body Weight Used fields for a new row of `exercise`: the entry for a Bodyweight Exercise,
    null otherwise (and for any client-sent value)."""
    if entry is None or exercise is None or exercise.body_weight_share is None or exercise.category == 'cardio':
        return {'body_weight_used': None, 'body_weight_used_unit': None}
    return {'body_weight_used': entry.weight, 'body_weight_used_unit': entry.weight_unit}


def set_load_lb(pe, index):
    """The load of set `index` in lb (ADR 0002: each row converted from the unit it was entered in)."""
    return to_lb(set_load(pe, index), getattr(pe, 'weight_unit', None))


def volume_lb(pe):
    """Volume (Σ reps × load) of a performed exercise, in lb."""
    return sum((reps or 0) * set_load_lb(pe, i) for i, reps in enumerate(pe.reps_per_set or []))


def logged_volume_lb(pe):
    """Volume of a performed exercise from its logged (added) weights only, in lb: nothing of the body weight."""
    return sum((reps or 0) * to_lb(logged_weight(pe, i), pe.weight_unit) for i, reps in enumerate(pe.reps_per_set or []))


def visible_volume_lb(viewer, workout):
    """
    The workout's volume as `viewer` may see it, in lb (ADR 0008): the stored total for its owner, logged weights only
    for anyone else. Reads `performed_exercises`: prefetch them for a list of workouts.
    """
    if workout.user_id == viewer.pk:
        return workout.total_volume
    return round(sum(logged_volume_lb(pe) for pe in workout.performed_exercises.all()))


class PerformedExerciseService:
    @staticmethod
    def get_user_performed_exercises(user: User) -> List[PerformedExercise]:
        """
        Get all performed exercises for a user's workouts
        """
        return PerformedExercise.objects.filter(workout__user=user)
    
    @staticmethod
    def get_exercise_history(user: User, exercise_id: int, limit: int) -> List[PerformedExercise]:
        """
        The user's sessions of one exercise, newest workout first, capped at `limit`
        """
        return list(
            PerformedExercise.objects.filter(workout__user=user, exercise_id=exercise_id)
            .select_related('workout')
            .order_by('-workout__date', '-id')[:limit]
        )

    @staticmethod
    def create_performed_exercise(data: dict) -> PerformedExercise:
        """
        Create a new performed exercise for a workout
        """
        data = {**data, **snapshot_fields(
            data.get('exercise'), body_weight_snapshot(data['workout'].user, data['workout'].workout_day))}
        performed = PerformedExercise.objects.create(**data)
        PerformedExerciseService.refresh_total_volume(performed.workout)
        return performed

    @staticmethod
    def refresh_total_volume(workout: Workout) -> None:
        """Recompute the workout's stored `total_volume` (lb) from its rows."""
        from ..analytics import workout_volume_lb
        workout.total_volume = workout_volume_lb(workout.performed_exercises.select_related('exercise'))
        workout.save(update_fields=['total_volume'])
    
    @staticmethod
    def verify_workout_ownership(workout: Workout, user: User) -> bool:
        """
        Verify that a workout belongs to the specified user
        """
        if workout.user != user:
            raise WorkoutPermissionError()
        return True
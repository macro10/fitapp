from ..models import PerformedExercise, Workout, to_lb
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


def set_load(pe, index):
    """The load of set `index` in the row's `weight_unit` (today: the logged weight)."""
    return logged_weight(pe, index)


def set_load_lb(pe, index):
    """The load of set `index` in lb (ADR 0002: each row converted from the unit it was entered in)."""
    return to_lb(set_load(pe, index), getattr(pe, 'weight_unit', None))


def volume_lb(pe):
    """Volume (Σ reps × load) of a performed exercise, in lb."""
    return sum((reps or 0) * set_load_lb(pe, i) for i, reps in enumerate(pe.reps_per_set or []))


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
        performed = PerformedExercise.objects.create(**data)
        PerformedExerciseService.refresh_total_volume(performed.workout)
        return performed

    @staticmethod
    def refresh_total_volume(workout: Workout) -> None:
        """Recompute the workout's stored `total_volume` (lb) from its rows."""
        from ..analytics import workout_volume_lb
        workout.total_volume = workout_volume_lb(workout.performed_exercises.all())
        workout.save(update_fields=['total_volume'])
    
    @staticmethod
    def verify_workout_ownership(workout: Workout, user: User) -> bool:
        """
        Verify that a workout belongs to the specified user
        """
        if workout.user != user:
            raise WorkoutPermissionError()
        return True
from ..models import PerformedExercise, Workout
from django.contrib.auth.models import User
from typing import List
from ..exceptions.exceptions import WorkoutPermissionError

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
        return PerformedExercise.objects.create(**data)
    
    @staticmethod
    def verify_workout_ownership(workout: Workout, user: User) -> bool:
        """
        Verify that a workout belongs to the specified user
        """
        if workout.user != user:
            raise WorkoutPermissionError()
        return True
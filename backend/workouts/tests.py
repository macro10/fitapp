from django.contrib.auth.models import User
from django.test import TestCase

from .models import Exercise, PerformedExercise, Workout


class ExerciseModelTests(TestCase):
    def test_create_exercise_and_str(self):
        exercise = Exercise.objects.create(name="Bench Press", muscle_group="chest")

        self.assertEqual(str(exercise), "Bench Press")
        self.assertFalse(exercise.is_custom)
        self.assertEqual(exercise.primaryMuscles, [])


class WorkoutModelTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")

    def test_create_workout_with_total_volume(self):
        workout = Workout.objects.create(user=self.user, name="Chest Workout", total_volume=4050)
        workout.refresh_from_db()

        self.assertEqual(workout.user, self.user)
        self.assertEqual(workout.total_volume, 4050)
        self.assertEqual(workout.name, "Chest Workout")

    def test_workout_defaults(self):
        workout = Workout.objects.create(user=self.user)
        workout.refresh_from_db()

        self.assertEqual(workout.total_volume, 0)
        self.assertEqual(workout.name, "Untitled Workout")
        self.assertIn("lifter's workout on", str(workout))


class PerformedExerciseModelTests(TestCase):
    def test_json_arrays_round_trip(self):
        user = User.objects.create_user(username="lifter", password="pw")
        workout = Workout.objects.create(user=user)
        exercise = Exercise.objects.create(name="Squat", muscle_group="legs")

        pe = PerformedExercise.objects.create(
            workout=workout,
            exercise=exercise,
            sets=3,
            reps_per_set=[10, 8, 8],
            weights_per_set=[135, 135, 137.5],
        )
        pe = PerformedExercise.objects.get(pk=pe.pk)

        self.assertEqual(pe.reps_per_set, [10, 8, 8])
        self.assertEqual(pe.weights_per_set, [135, 135, 137.5])
        self.assertEqual(list(workout.performed_exercises.all()), [pe])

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


from rest_framework.test import APITestCase

from .models import TemplateExercise, WorkoutTemplate


class WorkoutTemplateAPITests(APITestCase):
    url = "/api/templates/"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.squat = Exercise.objects.create(name="Squat", muscle_group="legs")
        self.client.force_authenticate(self.user)

    def _payload(self, name="Push Day"):
        # Deliberately not in id order, to prove list order is kept
        return {
            "name": name,
            "exercises": [
                {"exercise_id": self.squat.id, "target_sets": 4},
                {"exercise_id": self.bench.id, "target_sets": 3},
                {"exercise_id": self.row.id, "target_sets": 5},
            ],
        }

    def _make_template(self, user, name="T"):
        t = WorkoutTemplate.objects.create(user=user, name=name)
        TemplateExercise.objects.create(template=t, exercise=self.bench, order=0, target_sets=3)
        return t

    def test_create_preserves_order_and_target_sets(self):
        res = self.client.post(self.url, self._payload(), format="json")

        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["name"], "Push Day")
        self.assertEqual(
            [(e["exercise"]["id"], e["order"], e["target_sets"]) for e in res.data["exercises"]],
            [(self.squat.id, 0, 4), (self.bench.id, 1, 3), (self.row.id, 2, 5)],
        )
        template = WorkoutTemplate.objects.get(pk=res.data["id"])
        self.assertEqual(template.user, self.user)
        self.assertEqual(template.exercises.count(), 3)

    def test_list_returns_own_templates_with_exercises_in_order(self):
        self.client.post(self.url, self._payload(), format="json")
        self._make_template(self.other, name="Not mine")

        res = self.client.get(self.url)

        self.assertEqual(res.status_code, 200)
        self.assertEqual([t["name"] for t in res.data], ["Push Day"])
        self.assertEqual(
            [e["exercise"]["name"] for e in res.data[0]["exercises"]],
            ["Squat", "Bench Press", "Row"],
        )

    def test_detail_returns_exercises_in_order(self):
        created = self.client.post(self.url, self._payload(), format="json").data

        res = self.client.get(f"{self.url}{created['id']}/")

        self.assertEqual(res.status_code, 200)
        self.assertEqual([e["order"] for e in res.data["exercises"]], [0, 1, 2])
        self.assertEqual(
            [e["exercise"]["id"] for e in res.data["exercises"]],
            [self.squat.id, self.bench.id, self.row.id],
        )

    def test_delete_own_template(self):
        t = self._make_template(self.user)

        res = self.client.delete(f"{self.url}{t.id}/")

        self.assertEqual(res.status_code, 204)
        self.assertFalse(WorkoutTemplate.objects.filter(pk=t.id).exists())
        self.assertFalse(TemplateExercise.objects.filter(template_id=t.id).exists())

    def test_delete_template_keeps_workouts_logged_from_it(self):
        t = self._make_template(self.user, name="Bench Day")
        workout = Workout.objects.create(user=self.user, name="Chest Workout", total_volume=3000)
        PerformedExercise.objects.create(
            workout=workout, exercise=self.bench, sets=3,
            reps_per_set=[10, 10, 10], weights_per_set=[100, 100, 100],
        )

        self.assertEqual(self.client.delete(f"{self.url}{t.id}/").status_code, 204)

        workout.refresh_from_db()
        self.assertEqual(workout.name, "Chest Workout")
        self.assertEqual(workout.performed_exercises.count(), 1)
        self.assertTrue(Exercise.objects.filter(pk=self.bench.id).exists())

    def test_other_users_template_is_404_for_detail_and_delete(self):
        t = self._make_template(self.other)

        self.assertEqual(self.client.get(f"{self.url}{t.id}/").status_code, 404)
        self.assertEqual(self.client.delete(f"{self.url}{t.id}/").status_code, 404)
        self.assertTrue(WorkoutTemplate.objects.filter(pk=t.id).exists())

    def test_unauthenticated_is_401(self):
        t = self._make_template(self.user)
        self.client.force_authenticate(None)

        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertEqual(self.client.post(self.url, self._payload(), format="json").status_code, 401)
        self.assertEqual(self.client.get(f"{self.url}{t.id}/").status_code, 401)
        self.assertEqual(self.client.delete(f"{self.url}{t.id}/").status_code, 401)

    def test_create_requires_name_and_exercises(self):
        res = self.client.post(self.url, {"name": "  ", "exercises": []}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertFalse(WorkoutTemplate.objects.exists())

    def test_cannot_use_another_users_custom_exercise(self):
        theirs = Exercise.objects.create(name="Secret", is_custom=True, owner=self.other)
        payload = {"name": "X", "exercises": [{"exercise_id": theirs.id, "target_sets": 3}]}

        res = self.client.post(self.url, payload, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertFalse(WorkoutTemplate.objects.exists())

    def test_update_not_allowed(self):
        t = self._make_template(self.user)

        res = self.client.patch(f"{self.url}{t.id}/", {"name": "New"}, format="json")

        self.assertEqual(res.status_code, 405)

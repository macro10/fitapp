import random
import uuid
from datetime import date, datetime, time, timedelta, timezone as dt_timezone
from importlib import import_module
from unittest.mock import patch

from django.utils import timezone
from django.apps import apps as django_apps
from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from .models import (
    BodyWeightEntry, Break, ChallengeMember, Crew, CrewChallenge, CrewMember, CrewWeek, Exercise, Friendship, HabitGoal, PerformedExercise, StrengthGoal,
    Kudos, Workout,
)
from .services.crew_challenge_service import CrewChallengeService
from .services.crew_service import CrewService
from .services.performed_exercise_service import PerformedExerciseService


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


class ExerciseHistoryApiTests(TestCase):
    def setUp(self):
        from datetime import datetime, timezone as dt_tz
        from rest_framework.test import APIClient

        self.client = APIClient()
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.squat = Exercise.objects.create(name="Squat", muscle_group="legs")

        def log(user, exercise, day, reps, weights):
            workout = Workout.objects.create(
                user=user, date=datetime(2026, 11, day, 12, tzinfo=dt_tz.utc)
            )
            return PerformedExercise.objects.create(
                workout=workout, exercise=exercise, sets=len(reps),
                reps_per_set=reps, weights_per_set=weights,
            )

        self.log = log
        self.old = log(self.user, self.bench, 20, [10, 10], [125, 125])
        self.newest = log(self.user, self.bench, 28, [10, 8, 8], [135, 135, 135])
        self.middle = log(self.user, self.bench, 24, [8, 8], [130, 130])
        log(self.other, self.bench, 29, [5], [225])
        log(self.user, self.squat, 27, [5], [185])

    def url(self, exercise, query=""):
        return f"/api/exercises/{exercise.id}/history/{query}"

    def test_unauthenticated_is_401(self):
        self.assertEqual(self.client.get(self.url(self.bench)).status_code, 401)

    def test_returns_only_users_sessions_for_exercise_newest_first(self):
        self.client.force_authenticate(self.user)
        resp = self.client.get(self.url(self.bench))

        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertEqual([s["id"] for s in data], [self.newest.id, self.middle.id, self.old.id])
        self.assertEqual(data[0]["reps_per_set"], [10, 8, 8])
        self.assertEqual(data[0]["weights_per_set"], [135, 135, 135])
        self.assertTrue(data[0]["date"].startswith("2026-11-28"))

    def test_other_user_sees_only_their_own(self):
        self.client.force_authenticate(self.other)
        data = self.client.get(self.url(self.bench)).json()

        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["reps_per_set"], [5])

    def test_no_history_returns_empty_list(self):
        self.client.force_authenticate(self.other)
        resp = self.client.get(self.url(self.squat))

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), [])

    def test_limit_caps_results(self):
        self.client.force_authenticate(self.user)
        data = self.client.get(self.url(self.bench, "?limit=2")).json()

        self.assertEqual([s["id"] for s in data], [self.newest.id, self.middle.id])

    def test_sessions_include_cardio_fields(self):
        from datetime import datetime, timezone as dt_tz
        run = Exercise.objects.create(name="Run", muscle_group="legs", category="cardio")
        w = Workout.objects.create(user=self.user, date=datetime(2026, 11, 28, tzinfo=dt_tz.utc))
        PerformedExercise.objects.create(
            workout=w, exercise=run, sets=0, reps_per_set=[], weights_per_set=[],
            duration_sec=1800, distance="3.10", distance_unit="km",
        )
        self.client.force_authenticate(self.user)

        cardio = self.client.get(self.url(run)).json()[0]
        strength = self.client.get(self.url(self.bench)).json()[0]

        self.assertEqual(cardio["duration_sec"], 1800)
        self.assertEqual(cardio["distance"], 3.1)
        self.assertEqual(cardio["distance_unit"], "km")
        self.assertEqual(cardio["reps_per_set"], [])
        self.assertIsNone(strength["duration_sec"])
        self.assertIsNone(strength["distance"])
        self.assertIsNone(strength["distance_unit"])

    def test_default_limit_is_20(self):
        for day in range(1, 26):
            self.log(self.user, self.squat, day, [5], [185])
        self.client.force_authenticate(self.user)

        self.assertEqual(len(self.client.get(self.url(self.squat)).json()), 20)
        self.assertEqual(len(self.client.get(self.url(self.squat, "?limit=abc")).json()), 20)


class ExerciseHowToApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.bench = Exercise.objects.create(
            name="Bench Press", muscle_group="chest", equipment="barbell", primaryMuscles=["chest"],
            instructions=["Lie down.", "Press."], images=["https://raw.githubusercontent.com/a/0.jpg"])
        self.bare = Exercise.objects.create(name="Bare", muscle_group="chest")
        self.mine = Exercise.objects.create(
            name="My Fly", muscle_group="chest", equipment="barbell", is_custom=True, owner=self.user)
        self.theirs = Exercise.objects.create(
            name="Their Fly", muscle_group="chest", is_custom=True, owner=self.other, note="secret cue")
        self.client.force_authenticate(self.user)

    def listed(self):
        return {e["name"]: e for e in self.client.get("/api/exercises/").data}

    def save_note(self, exercise, note):
        return self.client.patch(f"/api/exercises/{exercise.id}/", {"note": note}, format="json")

    def test_list_says_only_whether_there_is_a_how_to(self):
        listed = self.listed()
        self.assertEqual([listed[name]["has_how_to"] for name in ("Bench Press", "Bare", "My Fly")], [True, False, False])
        self.assertNotIn("Their Fly", listed)
        for field in ("instructions", "images", "note"):
            self.assertNotIn(field, listed["Bench Press"])
        self.assertEqual(listed["Bench Press"]["equipment"], "barbell")

    def test_one_exercise_has_the_whole_how_to(self):
        data = self.client.get(f"/api/exercises/{self.bench.id}/").data
        self.assertEqual(data["instructions"], ["Lie down.", "Press."])
        self.assertEqual(data["images"], ["https://raw.githubusercontent.com/a/0.jpg"])
        self.assertEqual(data["note"], "")

    def test_owner_writes_and_clears_a_note(self):
        res = self.save_note(self.mine, "Elbows in.\nSlow down.")
        self.assertEqual((res.status_code, res.data["note"], res.data["has_how_to"]),
                         (200, "Elbows in.\nSlow down.", True))
        self.assertTrue(self.listed()["My Fly"]["has_how_to"])
        self.assertEqual(self.save_note(self.mine, "").data["has_how_to"], False)

    def test_note_is_at_most_500_characters(self):
        self.assertEqual(self.save_note(self.mine, "x" * 500).status_code, 200)
        self.assertEqual(self.save_note(self.mine, "x" * 501).status_code, 400)

    def test_notes_of_others_and_of_the_catalog_are_out_of_reach(self):
        self.assertEqual(self.client.get(f"/api/exercises/{self.theirs.id}/").status_code, 404)
        self.assertEqual(self.save_note(self.theirs, "hi").status_code, 404)
        self.assertEqual(self.save_note(self.bench, "hi").status_code, 404)

    def test_a_friend_never_gets_the_note(self):
        low, high = sorted([self.user, self.other], key=lambda u: u.id)
        Friendship.objects.create(user_low=low, user_high=high)
        workout = Workout.objects.create(user=self.other, name="Chest Workout")
        PerformedExercise.objects.create(
            workout=workout, exercise=self.theirs, sets=1, reps_per_set=[5], weights_per_set=[50], weight_unit="lb")
        for url in ("/api/feed/", f"/api/feed/workouts/{workout.id}/"):
            res = self.client.get(url)
            self.assertEqual(res.status_code, 200)
            self.assertIn("Chest Workout", res.content.decode())
            self.assertNotIn("secret cue", res.content.decode())


class ExerciseWriteApiTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.global_ex = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.mine = Exercise.objects.create(name="My Fly", muscle_group="chest", is_custom=True, owner=self.user)
        self.theirs = Exercise.objects.create(name="Their Fly", muscle_group="chest", is_custom=True, owner=self.other)
        self.client.force_authenticate(self.user)

    def test_can_rename_own_custom_exercise(self):
        res = self.client.patch(f"/api/exercises/{self.mine.id}/", {"name": "Cable Fly", "muscle_group": "back"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.mine.refresh_from_db()
        self.assertEqual((self.mine.name, self.mine.muscle_group), ("Cable Fly", "back"))

    def test_cannot_edit_or_delete_global_or_others_exercises(self):
        for ex in (self.global_ex, self.theirs):
            url = f"/api/exercises/{ex.id}/"
            self.assertEqual(self.client.patch(url, {"name": "x"}, format="json").status_code, 404)
            self.assertEqual(self.client.delete(url).status_code, 404)
        self.global_ex.refresh_from_db()
        self.assertEqual(self.global_ex.name, "Bench Press")

    def test_category_is_fixed_once_created(self):
        res = self.client.post("/api/exercises/", {"name": "Assault Bike", "muscle_group": "legs", "category": "cardio"}, format="json")
        self.assertEqual((res.status_code, res.json()["category"]), (201, "cardio"))
        url = f"/api/exercises/{res.json()['id']}/"
        self.assertEqual(self.client.patch(url, {"category": "strength"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"name": "Assault Bike 2", "category": "cardio"}, format="json").status_code, 200)
        self.assertEqual(Exercise.objects.get(id=res.json()["id"]).category, "cardio")

    def test_uses_a_barbell_is_set_and_cleared_on_own_custom_exercises_only(self):
        res = self.client.post("/api/exercises/", {"name": "Zercher", "muscle_group": "legs", "equipment": "barbell"}, format="json")
        self.assertEqual((res.status_code, res.json()["equipment"]), (201, "barbell"))
        url = f"/api/exercises/{res.json()['id']}/"
        self.assertEqual(self.client.patch(url, {"name": "Zercher 2"}, format="json").json()["equipment"], "barbell")
        res = self.client.patch(url, {"equipment": None}, format="json")
        self.assertEqual((res.status_code, res.json()["equipment"]), (200, None))
        for ex in (self.global_ex, self.theirs):
            res = self.client.patch(f"/api/exercises/{ex.id}/", {"equipment": "barbell"}, format="json")
            self.assertEqual(res.status_code, 404)

    def test_global_exercise_still_readable(self):
        self.assertEqual(self.client.get(f"/api/exercises/{self.global_ex.id}/").status_code, 200)


class AuthErrorPayloadApiTests(APITestCase):
    """The auth screen maps these payloads to distinct messages; pin them."""

    def setUp(self):
        User.objects.create_user(username='taken', password='longenough')

    def test_register_username_taken_is_a_username_field_error(self):
        res = self.client.post('/api/register/', {'username': 'taken', 'password': 'longenough', 'gender': 'female'}, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('already exists', res.data['error']['fields']['username'][0])

    def test_register_blank_fields_are_field_errors(self):
        res = self.client.post('/api/register/', {'username': '', 'password': ''}, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(set(res.data['error']['fields']), {'username', 'password'})

    def test_register_short_password_is_a_password_field_error(self):
        res = self.client.post('/api/register/', {'username': 'fresh', 'password': 'short', 'gender': 'female'}, format='json')
        self.assertEqual(res.status_code, 400)
        self.assertIn('password', res.data['error']['fields'])
        self.assertFalse(User.objects.filter(username='fresh').exists())

    def test_register_success(self):
        res = self.client.post('/api/register/', {'username': 'fresh', 'password': 'longenough', 'gender': 'female'}, format='json')
        self.assertEqual(res.status_code, 201)
        self.assertTrue(User.objects.filter(username='fresh').exists())

    def test_login_wrong_credentials_is_401(self):
        res = self.client.post('/api/login/', {'username': 'taken', 'password': 'wrong'}, format='json')
        self.assertEqual(res.status_code, 401)


class SupersetWorkoutAPITests(APITestCase):
    url = "/api/workouts/"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.squat = Exercise.objects.create(name="Squat", muscle_group="legs")
        self.client.force_authenticate(self.user)

    def _pe(self, exercise, group=None, reps=(10, 8)):
        item = {
            "exercise_id": exercise.id,
            "sets": len(reps),
            "reps_per_set": list(reps),
            "weights_per_set": [100] * len(reps),
            "weight_unit": "lb",
        }
        if group is not None:
            item["superset_group"] = group
        return item

    def _post(self, items):
        return self.client.post(
            self.url,
            {"name": "Push", "total_volume": 0, "performed_exercises": items},
            format="json",
        )

    def test_create_and_read_back_superset_groups(self):
        res = self._post([self._pe(self.bench, 7), self._pe(self.row, 7), self._pe(self.squat)])

        self.assertEqual(res.status_code, 201, res.data)
        detail = self.client.get(f"{self.url}{res.data['id']}/").data
        self.assertEqual(
            [(e["exercise"]["id"], e["superset_group"]) for e in detail["performed_exercises"]],
            [(self.bench.id, 7), (self.row.id, 7), (self.squat.id, None)],
        )
        self.assertEqual(detail["performed_exercises"][0]["reps_per_set"], [10, 8])

    def test_payload_without_superset_group_still_works(self):
        res = self._post([self._pe(self.bench), self._pe(self.row)])

        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual([e["superset_group"] for e in res.data["performed_exercises"]], [None, None])

    def test_workout_without_exercises_still_works(self):
        res = self.client.post(self.url, {"name": "Push", "total_volume": 0}, format="json")

        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["performed_exercises"], [])

    def test_rejects_one_member_group(self):
        res = self._post([self._pe(self.bench, 1), self._pe(self.row)])

        self.assertEqual(res.status_code, 400)
        self.assertIn("performed_exercises", res.data["error"]["fields"])
        self.assertFalse(Workout.objects.exists())

    def test_rejects_duplicate_exercise_in_group(self):
        res = self._post([self._pe(self.bench, 1), self._pe(self.bench, 1)])

        self.assertEqual(res.status_code, 400)
        self.assertFalse(Workout.objects.exists())

    def test_same_exercise_in_different_groups_is_fine(self):
        res = self._post([
            self._pe(self.bench, 1), self._pe(self.row, 1),
            self._pe(self.bench, 2), self._pe(self.squat, 2),
        ])

        self.assertEqual(res.status_code, 201, res.data)

    def test_performed_exercise_endpoint_cannot_set_group(self):
        workout = Workout.objects.create(user=self.user)
        res = self.client.post(
            "/api/performed-exercises/",
            {**self._pe(self.bench, 3), "workout": workout.id},
            format="json",
        )

        self.assertEqual(res.status_code, 201, res.data)
        self.assertIsNone(PerformedExercise.objects.get().superset_group)


class SupersetTemplateAPITests(APITestCase):
    url = "/api/templates/"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.squat = Exercise.objects.create(name="Squat", muscle_group="legs")
        self.client.force_authenticate(self.user)

    def _item(self, exercise, group=None):
        item = {"exercise_id": exercise.id, "target_sets": 3}
        if group is not None:
            item["superset_group"] = group
        return item

    def test_save_as_template_copies_workout_superset_groups(self):
        workout = self.client.post("/api/workouts/", {"name": "W", "total_volume": 0, "performed_exercises": [
            {"exercise_id": e.id, "sets": 1, "reps_per_set": [5], "weights_per_set": [100], "weight_unit": "lb", "superset_group": g}
            for e, g in [(self.squat, None), (self.bench, 7), (self.row, 7)]
        ]}, format="json").data
        # "Save as template" sends each performed exercise with its group
        items = [
            {"exercise_id": pe["exercise"]["id"], "target_sets": pe["sets"],
             **({"superset_group": pe["superset_group"]} if pe["superset_group"] is not None else {})}
            for pe in sorted(workout["performed_exercises"], key=lambda pe: pe["id"])
        ]
        res = self.client.post(self.url, {"name": "From W", "exercises": items}, format="json")

        self.assertEqual(res.status_code, 201, res.data)
        detail = self.client.get(f"{self.url}{res.data['id']}/").data
        self.assertEqual(
            [(e["exercise"]["id"], e["order"], e["superset_group"]) for e in detail["exercises"]],
            [(self.squat.id, 0, None), (self.bench.id, 1, 7), (self.row.id, 2, 7)],
        )

    def test_create_and_read_back_superset_groups(self):
        res = self.client.post(self.url, {"name": "SS", "exercises": [
            self._item(self.squat), self._item(self.bench, 4), self._item(self.row, 4),
        ]}, format="json")

        self.assertEqual(res.status_code, 201, res.data)
        detail = self.client.get(f"{self.url}{res.data['id']}/").data
        self.assertEqual(
            [(e["exercise"]["id"], e["superset_group"]) for e in detail["exercises"]],
            [(self.squat.id, None), (self.bench.id, 4), (self.row.id, 4)],
        )

    def test_payload_without_superset_group_still_works(self):
        res = self.client.post(self.url, {"name": "Plain", "exercises": [self._item(self.bench)]}, format="json")

        self.assertEqual(res.status_code, 201, res.data)
        self.assertIsNone(res.data["exercises"][0]["superset_group"])

    def test_rejects_one_member_group(self):
        res = self.client.post(self.url, {"name": "SS", "exercises": [
            self._item(self.bench, 1), self._item(self.row),
        ]}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertIn("exercises", res.data["error"]["fields"])
        self.assertFalse(WorkoutTemplate.objects.exists())

    def test_rejects_duplicate_exercise_in_group(self):
        res = self.client.post(self.url, {"name": "SS", "exercises": [
            self._item(self.bench, 1), self._item(self.bench, 1),
        ]}, format="json")

        self.assertEqual(res.status_code, 400)
        self.assertFalse(WorkoutTemplate.objects.exists())


class CardioWorkoutAPITests(APITestCase):
    url = "/api/workouts/"

    def setUp(self):
        self.user = User.objects.create_user(username="runner", password="pw")
        self.run = Exercise.objects.create(name="Running, Treadmill", muscle_group="legs", category="cardio")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.client.force_authenticate(self.user)

    def _strength(self, exercise, group=None):
        item = {
            "exercise_id": exercise.id, "sets": 2, "reps_per_set": [10, 8], "weights_per_set": [100, 100],
            "weight_unit": "lb",
        }
        if group is not None:
            item["superset_group"] = group
        return item

    def _cardio(self, **extra):
        return {"exercise_id": self.run.id, "duration_sec": 1800, **extra}

    def _post(self, items, name="Cardio Workout"):
        return self.client.post(
            self.url, {"name": name, "total_volume": 0, "performed_exercises": items}, format="json"
        )

    def _assert_rejected(self, items, field):
        res = self._post(items)
        self.assertEqual(res.status_code, 400, res.data)
        self.assertIn(field, str(res.data["error"]["fields"]))
        self.assertFalse(Workout.objects.exists())

    def test_summary_list_carries_total_cardio_duration(self):
        self._post([self._cardio(), self._cardio(duration_sec=630)])
        self._post([self._strength(self.bench), self._cardio(duration_sec=600)], name="Chest Workout")
        self._post([self._strength(self.bench)], name="Chest Workout")

        rows = self.client.get(f"{self.url}?summary=1").json()
        by_id = sorted(rows, key=lambda r: r["id"])
        self.assertEqual([r["cardio_duration_sec"] for r in by_id], [2430, 600, 0])
        self.assertEqual(set(by_id[0]), {
            "id", "date", "workout_day", "name", "total_volume", "cardio_duration_sec",
            "exercise_count", "total_sets", "muscle_groups", "pr_count",
        })

    def test_legacy_set_based_cardio_row_stays_patchable(self):
        workout = Workout.objects.create(user=self.user, name="Old")
        row = PerformedExercise.objects.create(
            workout=workout, exercise=self.run, sets=1, reps_per_set=[10], weights_per_set=[0]
        )
        res = self.client.patch(f"/api/performed-exercises/{row.id}/", {"reps_per_set": [12]}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        row.refresh_from_db()
        self.assertEqual(row.reps_per_set, [12])

    def test_create_and_read_back_cardio_with_distance(self):
        res = self._post([self._cardio(distance=3.1, distance_unit="mi")])

        self.assertEqual(res.status_code, 201, res.data)
        row = self.client.get(f"{self.url}{res.data['id']}/").json()["performed_exercises"][0]
        self.assertEqual(
            (row["sets"], row["reps_per_set"], row["weights_per_set"], row["duration_sec"], row["distance"], row["distance_unit"]),
            (0, [], [], 1800, 3.1, "mi"),
        )
        self.assertEqual(res.data["name"], "Cardio Workout")

    def test_create_cardio_without_distance(self):
        res = self._post([self._cardio()])

        self.assertEqual(res.status_code, 201, res.data)
        row = res.data["performed_exercises"][0]
        self.assertEqual((row["duration_sec"], row["distance"], row["distance_unit"]), (1800, None, None))

    def test_mixed_strength_and_cardio(self):
        res = self._post([self._strength(self.bench), self._cardio(distance=5, distance_unit="km")], name="Chest Workout")

        self.assertEqual(res.status_code, 201, res.data)
        rows = res.data["performed_exercises"]
        self.assertEqual(rows[0]["reps_per_set"], [10, 8])
        self.assertIsNone(rows[0]["duration_sec"])
        self.assertEqual((rows[1]["sets"], rows[1]["distance_unit"]), (0, "km"))

    def test_rejects_cardio_without_duration(self):
        self._assert_rejected([{"exercise_id": self.run.id}], "duration_sec")

    def test_rejects_cardio_with_reps(self):
        self._assert_rejected([self._cardio(sets=1, reps_per_set=[10])], "reps_per_set")

    def test_rejects_distance_without_unit(self):
        self._assert_rejected([self._cardio(distance=3)], "distance")

    def test_rejects_unit_without_distance(self):
        self._assert_rejected([self._cardio(distance_unit="km")], "distance")

    def test_rejects_strength_with_duration(self):
        self._assert_rejected([{**self._strength(self.bench), "duration_sec": 60}], "duration_sec")

    def test_rejects_cardio_in_superset(self):
        self._assert_rejected([self._strength(self.bench, 1), self._cardio(superset_group=1)], "superset_group")

    def test_strength_still_requires_sets_and_reps(self):
        self._assert_rejected([{"exercise_id": self.bench.id}], "reps_per_set")

    def test_performed_exercise_endpoint_cardio_rules(self):
        workout = Workout.objects.create(user=self.user)
        ok = self.client.post("/api/performed-exercises/", {**self._cardio(), "workout": workout.id}, format="json")
        bad = self.client.post(
            "/api/performed-exercises/", {"exercise_id": self.run.id, "workout": workout.id}, format="json"
        )
        strength_bad = self.client.post(
            "/api/performed-exercises/",
            {**self._strength(self.bench), "distance": 1, "distance_unit": "mi", "workout": workout.id},
            format="json",
        )

        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertEqual(PerformedExercise.objects.get().reps_per_set, [])
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(strength_bad.status_code, 400)



class CardioCatalogMigrationTests(TestCase):
    CARDIO = ['Running', 'Walking', 'Cycling', 'Swimming']

    def run_migration(self):
        migration = import_module('workouts.migrations.0013_cardio_exercise_catalog')
        migration.add_cardio_catalog(django_apps, None)

    def test_empty_db_migration_added_the_cardio_exercises(self):
        # The test DB is built by running all migrations, including this one
        for name in self.CARDIO:
            ex = Exercise.objects.get(name=name)
            self.assertEqual((ex.category, ex.muscle_group, ex.is_custom), ('cardio', 'legs', False))

    def test_rerun_is_idempotent_and_skips_existing_names(self):
        Exercise.objects.filter(name='Swimming').delete()
        Exercise.objects.create(name='Swimming', muscle_group='core', category='cardio')
        self.run_migration()
        self.run_migration()
        for name in self.CARDIO:
            self.assertEqual(Exercise.objects.filter(name=name).count(), 1)
        self.assertEqual(Exercise.objects.get(name='Swimming').muscle_group, 'core')  # left as is

    def test_burpees_and_jumping_jacks_become_strength(self):
        Exercise.objects.create(name='Burpees', muscle_group='legs', category='cardio')
        Exercise.objects.create(name='Jumping jacks', muscle_group='legs', category='plyometrics')
        Exercise.objects.create(name='Rowing, Stationary', muscle_group='back', category='cardio')
        self.run_migration()
        self.assertEqual(Exercise.objects.get(name='Burpees').category, 'strength')
        self.assertEqual(Exercise.objects.get(name='Jumping jacks').category, 'strength')
        self.assertEqual(Exercise.objects.get(name='Rowing, Stationary').category, 'cardio')

    def test_custom_exercise_with_a_builtin_name_is_untouched(self):
        user = User.objects.create_user(username='m', password='p')
        Exercise.objects.create(name='Burpees', muscle_group='legs', category='cardio', is_custom=True, owner=user)
        self.run_migration()
        self.assertEqual(Exercise.objects.get(name='Burpees').category, 'cardio')


class CardioTemplateAPITests(APITestCase):
    url = "/api/templates/"

    def setUp(self):
        self.user = User.objects.create_user(username="runner", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.run = Exercise.objects.create(name="Running", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.user)

    def _post(self, exercises, name="T"):
        return self.client.post(self.url, {"name": name, "exercises": exercises}, format="json")

    def test_cardio_item_with_null_target_is_kept(self):
        res = self._post([
            {"exercise_id": self.run.id, "target_sets": None},
            {"exercise_id": self.bench.id, "target_sets": 3},
        ])

        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(
            [(e["exercise"]["id"], e["target_sets"]) for e in res.data["exercises"]],
            [(self.run.id, None), (self.bench.id, 3)],
        )

    def test_cardio_only_template_with_omitted_target(self):
        res = self._post([{"exercise_id": self.run.id}], name="Run Day")

        self.assertEqual(res.status_code, 201, res.data)
        detail = self.client.get(f"{self.url}{res.data['id']}/")
        self.assertEqual([(e["exercise"]["id"], e["target_sets"]) for e in detail.data["exercises"]],
                         [(self.run.id, None)])

    def test_rejects_strength_item_without_target(self):
        for item in ({"exercise_id": self.bench.id, "target_sets": None}, {"exercise_id": self.bench.id}):
            res = self._post([item])
            self.assertEqual(res.status_code, 400, item)
        self.assertEqual(WorkoutTemplate.objects.count(), 0)

    def test_rejects_cardio_item_with_target(self):
        res = self._post([{"exercise_id": self.run.id, "target_sets": 3}])

        self.assertEqual(res.status_code, 400)
        self.assertEqual(WorkoutTemplate.objects.count(), 0)

    def test_rejects_cardio_in_superset_group(self):
        res = self._post([
            {"exercise_id": self.run.id, "target_sets": None, "superset_group": 1},
            {"exercise_id": self.bench.id, "target_sets": 3, "superset_group": 1},
            {"exercise_id": self.row.id, "target_sets": 3, "superset_group": 1},
        ])

        self.assertEqual(res.status_code, 400)
        self.assertEqual(WorkoutTemplate.objects.count(), 0)


class UserProfileAPITests(APITestCase):
    url = "/api/profile/"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.client.force_authenticate(self.user)

    def test_defaults_to_lb(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data, {"weight_unit": "lb", "gender": None})

    def test_patch_to_kg_and_read_back(self):
        res = self.client.patch(self.url, {"weight_unit": "kg"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(self.client.get(self.url).data["weight_unit"], "kg")

    def test_user_scoped(self):
        self.client.patch(self.url, {"weight_unit": "kg"}, format="json")
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).data["weight_unit"], "lb")

    def test_invalid_unit_rejected(self):
        res = self.client.patch(self.url, {"weight_unit": "stone"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.client.get(self.url).data["weight_unit"], "lb")

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)


class GenderAPITests(APITestCase):
    """Gender picks the user's body figure: required at sign-up, changeable, and private to the user."""
    profile = "/api/profile/"

    def register(self, **fields):
        body = {"username": "fresh", "password": "longenough", **fields}
        return self.client.post("/api/register/", body, format="json")

    def sign_in(self, username, gender):
        user = User.objects.create_user(username=username, password="pw")
        self.client.force_authenticate(user)
        self.assertEqual(self.client.patch(self.profile, {"gender": gender}, format="json").status_code, 200)
        return user

    def test_sign_up_saves_the_gender(self):
        res = self.register(gender="female")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(set(res.data), {"id", "username"})
        self.client.force_authenticate(User.objects.get(username="fresh"))
        self.assertEqual(self.client.get(self.profile).data["gender"], "female")

    def test_sign_up_without_gender_tells_an_older_page_to_reload(self):
        res = self.register()
        self.assertEqual(res.status_code, 400)
        fields = res.data["error"]["fields"]
        self.assertEqual(fields["gender"], ["Choose female or male."])
        # A page from before the choice existed only shows username and password messages
        self.assertEqual(fields["username"], ["Sign-up has changed. Reload the page and try again."])
        self.assertFalse(User.objects.filter(username="fresh").exists())

    def test_sign_up_rejects_any_other_value(self):
        for value in ("other", "", None):
            res = self.register(gender=value)
            self.assertEqual(res.status_code, 400, value)
            self.assertEqual(set(res.data["error"]["fields"]), {"gender"})
        self.assertFalse(User.objects.filter(username="fresh").exists())

    def test_change_it_but_never_clear_it(self):
        self.sign_in("lifter", "female")
        self.client.patch(self.profile, {"gender": "male"}, format="json")
        for value in (None, "", "other"):
            self.assertEqual(self.client.patch(self.profile, {"gender": value}, format="json").status_code, 400, value)
        self.assertEqual(self.client.get(self.profile).data, {"weight_unit": "lb", "gender": "male"})

    def test_other_users_never_see_it(self):
        noah = self.sign_in("noah", "male")
        bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        workout_id = self.client.post("/api/workouts/", {"name": "W", "total_volume": 0, "performed_exercises": [
            {"exercise_id": bench.id, "sets": 1, "reps_per_set": [5], "weights_per_set": [100], "weight_unit": "lb"},
        ]}, format="json").data["id"]
        token = self.client.get("/api/invite-link/").data["token"]
        self.client.post("/api/friend-requests/", {"username": "ana"}, format="json")

        self.sign_in("ana", "female")
        request = self.client.post("/api/friend-requests/", {"username": "noah"}, format="json")
        pending = self.client.get("/api/friends/")
        redeemed = self.client.post(f"/api/invite-link/{token}/redeem/")
        kudos = self.client.put(f"/api/feed/workouts/{workout_id}/kudos/")
        friends = self.client.get("/api/friends/")
        self.assertEqual([f["id"] for f in friends.data["friends"]], [noah.id])
        feed = self.client.get("/api/feed/")
        workout = self.client.get(f"/api/feed/workouts/{workout_id}/")
        self.assertEqual(kudos.status_code, 200)
        for res in (request, pending, redeemed, friends, feed, workout):
            self.assertContains(res, "noah", status_code=res.status_code)
            self.assertNotContains(res, "gender", status_code=res.status_code)
            self.assertNotContains(res, "male", status_code=res.status_code)


class WeightUnitAPITests(APITestCase):
    url = "/api/workouts/"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.run = Exercise.objects.create(name="Running", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.user)

    def _pe(self, exercise, unit, weights=(100, 100), reps=(10, 10)):
        item = {"exercise_id": exercise.id, "sets": len(reps), "reps_per_set": list(reps),
                "weights_per_set": list(weights)}
        if unit is not None:
            item["weight_unit"] = unit
        return item

    def _post(self, items):
        return self.client.post(self.url, {"name": "W", "total_volume": 0, "performed_exercises": items}, format="json")

    def test_round_trip_in_detail_and_history(self):
        res = self._post([self._pe(self.bench, "kg", weights=(61.25, 60))])
        self.assertEqual(res.status_code, 201, res.data)
        detail = self.client.get(f"{self.url}{res.data['id']}/").data
        pe = detail["performed_exercises"][0]
        self.assertEqual((pe["weight_unit"], pe["weights_per_set"]), ("kg", [61.25, 60]))
        history = self.client.get(f"/api/exercises/{self.bench.id}/history/").data
        self.assertEqual(history[0]["weight_unit"], "kg")

    def test_strength_requires_weight_unit(self):
        res = self._post([self._pe(self.bench, None)])
        self.assertEqual(res.status_code, 400)
        self.assertIn("weight_unit", str(res.data["error"]["fields"]))
        self.assertFalse(Workout.objects.exists())

    def test_invalid_weight_unit_rejected(self):
        res = self._post([self._pe(self.bench, "stone")])
        self.assertEqual(res.status_code, 400)

    def test_cardio_rejects_weight_unit(self):
        res = self._post([{"exercise_id": self.run.id, "duration_sec": 600, "weight_unit": "kg"}])
        self.assertEqual(res.status_code, 400)
        self.assertIn("weight_unit", str(res.data["error"]["fields"]))

    def test_cardio_row_has_null_weight_unit(self):
        res = self._post([{"exercise_id": self.run.id, "duration_sec": 600}])
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIsNone(res.data["performed_exercises"][0]["weight_unit"])

    def test_performed_exercise_endpoint_accepts_and_requires_weight_unit(self):
        workout = Workout.objects.create(user=self.user)
        ok = self.client.post("/api/performed-exercises/", {**self._pe(self.bench, "kg"), "workout": workout.id},
                              format="json")
        bad = self.client.post("/api/performed-exercises/", {**self._pe(self.bench, None), "workout": workout.id},
                               format="json")
        self.assertEqual(ok.status_code, 201, ok.data)
        self.assertEqual(PerformedExercise.objects.get().weight_unit, "kg")
        self.assertEqual(bad.status_code, 400)

    def test_weight_unit_cannot_be_cleared_on_a_strength_row(self):
        res = self._post([self._pe(self.bench, "kg")])
        row_id = res.data["performed_exercises"][0]["id"]
        bad = self.client.patch(f"/api/performed-exercises/{row_id}/", {"weight_unit": None}, format="json")
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(PerformedExercise.objects.get(id=row_id).weight_unit, "kg")

    def test_performed_exercise_endpoint_keeps_total_volume_in_lb(self):
        res = self._post([self._pe(self.bench, "lb")])  # 2000 lb
        workout_id = res.data["id"]
        row_id = res.data["performed_exercises"][0]["id"]
        volume = lambda: Workout.objects.get(id=workout_id).total_volume
        self.client.post("/api/performed-exercises/",
                         {**self._pe(self.row, "kg"), "workout": workout_id}, format="json")
        self.assertEqual(volume(), 6409)
        self.client.patch(f"/api/performed-exercises/{row_id}/", {"weight_unit": "kg"}, format="json")
        self.assertEqual(volume(), 8818)
        self.client.delete(f"/api/performed-exercises/{row_id}/")
        self.assertEqual(volume(), 4409)

    def test_total_volume_of_kg_workout_is_in_lb(self):
        # 10 × 100 kg × 2 sets = 2000 kg = 4409.2 lb
        res = self._post([self._pe(self.bench, "kg")])
        self.assertEqual(Workout.objects.get(id=res.data["id"]).total_volume, 4409)

    def test_total_volume_of_mixed_workout_is_in_lb(self):
        # 2000 lb + 2000 kg (4409.2 lb)
        res = self._post([self._pe(self.bench, "lb"), self._pe(self.row, "kg")])
        self.assertEqual(res.data["total_volume"], 6409)

    def test_analytics_return_lb(self):
        self._post([self._pe(self.bench, "lb"), self._pe(self.row, "kg")])
        weekly = self.client.get("/api/analytics/weekly-volume/").json()
        self.assertEqual(round(weekly["weekly_volumes"][0]["totalVolume"]), 6409)


class WeightUnitMigrationTests(TestCase):
    def test_existing_strength_rows_become_lb_and_cardio_rows_stay_null(self):
        user = User.objects.create_user(username="m", password="p")
        workout = Workout.objects.create(user=user)
        bench = Exercise.objects.create(name="Bench", muscle_group="chest")
        run = Exercise.objects.create(name="Run", muscle_group="legs", category="cardio")
        strength = PerformedExercise.objects.create(workout=workout, exercise=bench, sets=1, reps_per_set=[5],
                                                    weights_per_set=[135])
        cardio = PerformedExercise.objects.create(workout=workout, exercise=run, sets=0, reps_per_set=[],
                                                  weights_per_set=[], duration_sec=600)
        import_module('workouts.migrations.0015_weight_unit').strength_rows_to_lb(django_apps, None)
        strength.refresh_from_db()
        cardio.refresh_from_db()
        self.assertEqual(strength.weight_unit, "lb")
        self.assertIsNone(cardio.weight_unit)


class RecordsAPITests(APITestCase):
    """GET /api/exercises/{id}/records/: est. 1RM, PR events and chart series, all weights in lb."""

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.run = Exercise.objects.create(name="Running", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.user)

    def _workout(self, day, user=None, hour=12):
        from datetime import datetime, timezone as dt_tz
        return Workout.objects.create(user=user or self.user, date=datetime(2026, 11, day, hour, tzinfo=dt_tz.utc))

    def log(self, day, reps, weights, unit="lb", user=None, workout=None):
        workout = workout or self._workout(day, user)
        PerformedExercise.objects.create(
            workout=workout, exercise=self.bench, sets=len(reps),
            reps_per_set=list(reps), weights_per_set=list(weights), weight_unit=unit,
        )
        return workout

    def cardio(self, day, duration, distance=None, unit=None):
        workout = self._workout(day)
        PerformedExercise.objects.create(
            workout=workout, exercise=self.run, sets=0, reps_per_set=[], weights_per_set=[],
            duration_sec=duration, distance=distance, distance_unit=unit,
        )
        return workout

    def get(self, exercise=None):
        res = self.client.get(f"/api/exercises/{(exercise or self.bench).id}/records/")
        self.assertEqual(res.status_code, 200)
        return res.json()

    def prs(self, exercise=None):
        return [(p["workout_id"], p["kind"], p["value"], p["previous_best"], p["unit"])
                for p in self.get(exercise)["prs"]]

    def test_unauthenticated_is_401(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f"/api/exercises/{self.bench.id}/records/").status_code, 401)

    def test_epley_best_e1rm_with_its_set(self):
        self.log(1, [5, 3], [100, 110])  # 116.67, 121.0
        w = self.log(2, [8], [100])  # 126.67
        best = self.get()["best_e1rm"]
        self.assertEqual(best["value"], 126.67)
        self.assertEqual(best["unit"], "lb")
        self.assertEqual(best["set"], {"weight": 100.0, "reps": 8, "weight_unit": "lb", "body_weight_share": None, "body_weight_used": None, "body_weight_used_unit": None})
        self.assertEqual(best["workout_id"], w.id)
        self.assertTrue(best["date"].startswith("2026-11-02"))

    def test_one_rep_is_its_weight(self):
        self.log(1, [1], [200])
        self.assertEqual(self.get()["best_e1rm"]["value"], 200)

    def test_over_12_reps_and_weight_0_excluded(self):
        self.log(1, [13, 5], [200, 0])
        data = self.get()
        self.assertIsNone(data["best_e1rm"])
        self.assertEqual(data["prs"], [])
        # the session still has a point: no Est. 1RM, but its best set (highest load)
        self.assertEqual(len(data["series"]), 1)
        self.assertIsNone(data["series"][0]["value"])
        self.assertEqual(data["series"][0]["set"], {"weight_lb": 200, "load_lb": 200, "reps": 13})
        self.log(2, [12], [100])  # eligible: 140
        data = self.get()
        self.assertEqual(data["best_e1rm"]["value"], 140)
        self.assertEqual([p["value"] for p in data["series"]], [None, 140])
        self.assertEqual(data["prs"], [])  # nothing with an Est. 1RM came before it

    def test_unlogged_trailing_sets_ignored(self):
        PerformedExercise.objects.create(
            workout=self._workout(1), exercise=self.bench, sets=1,
            reps_per_set=[5, 5], weights_per_set=[100, 300], weight_unit="lb",
        )
        self.assertEqual(self.get()["best_e1rm"]["value"], 116.67)

    def test_first_workout_is_not_a_pr(self):
        self.log(1, [5], [100])
        self.assertEqual(self.get()["prs"], [])

    def test_heaviest_and_e1rm_events(self):
        self.log(1, [5], [100])  # heaviest 100, e1rm 116.67
        w2 = self.log(2, [10], [100])  # e1rm 133.33 (same weight, more reps)
        w3 = self.log(3, [3], [140])  # heaviest 140, e1rm 154 -> both from one set
        self.assertEqual(self.prs(), [
            (w2.id, "e1rm", 133.33, 116.67, "lb"),
            (w3.id, "heaviest", 140, 100, "lb"),
            (w3.id, "e1rm", 154, 133.33, "lb"),
        ])
        self.assertTrue(self.get()["prs"][0]["date"].startswith("2026-11-02"))

    def test_ties_are_not_prs(self):
        self.log(1, [5], [100])
        self.log(2, [5], [100])
        self.assertEqual(self.prs(), [])

    def test_judged_only_against_earlier_workouts(self):
        self.log(1, [5], [100])
        self.log(3, [5], [150])
        w2 = self.log(2, [5], [120])  # logged last, dated before the 150: a PR over the 100
        prs = self.prs()
        self.assertIn((w2.id, "heaviest", 120, 100, "lb"), prs)
        self.assertEqual([p[3] for p in prs if p[1] == "heaviest"], [100, 120])

    def test_same_date_ordered_by_workout_id(self):
        first = self._workout(1)
        second = self._workout(1)
        self.log(1, [5], [100], workout=second)
        self.log(1, [5], [120], workout=first)
        # `first` has the lower id so it comes first: `second` (100) is no PR
        self.assertEqual(self.prs(), [])

    def test_mixed_units_compared_in_lb(self):
        self.log(1, [5], [100], unit="kg")  # 220.46 lb
        self.log(2, [5], [220])  # less than 100 kg: no PR
        w3 = self.log(3, [5], [102.5], unit="kg")  # 225.97 lb
        self.assertEqual([(p[0], p[1], p[2], p[3]) for p in self.prs()], [
            (w3.id, "heaviest", 225.97, 220.46),
            (w3.id, "e1rm", 263.64, 257.21),
        ])
        self.assertEqual(self.get()["best_e1rm"]["set"], {"weight": 102.5, "reps": 5, "weight_unit": "kg", "body_weight_share": None, "body_weight_used": None, "body_weight_used_unit": None})

    def test_deleting_a_workout_drops_its_prs(self):
        self.log(1, [5], [100])
        w2 = self.log(2, [5], [120])
        self.assertTrue(any(p[0] == w2.id for p in self.prs()))
        self.client.delete(f"/api/workouts/{w2.id}/")
        data = self.get()
        self.assertEqual(data["prs"], [])
        self.assertEqual(data["best_e1rm"]["value"], 116.67)

    def test_series_one_point_per_workout_in_order(self):
        w1 = self.log(1, [5], [100])
        w2 = self.log(2, [1], [90], workout=None)
        self.log(2, [10], [90], workout=w2)  # two rows of one workout: best of both
        self.assertEqual(
            [(p["workout_id"], p["value"]) for p in self.get()["series"]],
            [(w1.id, 116.67), (w2.id, 120)],
        )

    def test_series_points_carry_the_workouts_best_set_in_lb(self):
        self.log(1, [5, 8], [100, 95])  # best set = the heaviest, with its own reps; the value stays the best est. 1RM (95 x 8)
        self.log(2, [5], [50], unit="kg")
        series = self.get()["series"]
        self.assertEqual(series[0]["set"], {"weight_lb": 100, "load_lb": 100, "reps": 5})
        self.assertEqual(series[0]["value"], 120.33)
        self.assertEqual(series[1]["set"], {"weight_lb": 110.23, "load_lb": 110.23, "reps": 5})

    def test_series_set_of_a_bodyweight_exercise_has_added_weight_and_load(self):
        dip = Exercise.objects.create(name="Dip", muscle_group="chest", body_weight_share=70)
        PerformedExercise.objects.create(
            workout=self._workout(1), exercise=dip, sets=2, reps_per_set=[8, 6], weights_per_set=[25, 25],
            weight_unit="lb", body_weight_used=200, body_weight_used_unit="lb")
        series = self.client.get(f"/api/exercises/{dip.id}/records/").json()["series"]
        self.assertEqual(series[0]["set"], {"weight_lb": 25, "load_lb": 165, "reps": 8})

    def test_series_keeps_a_workout_without_an_eligible_set_with_a_null_value(self):
        w1 = self.log(1, [5], [100])
        w2 = self.log(2, [15, 14], [100, 100])  # over 12 reps: no est. 1RM
        series = self.get()["series"]
        self.assertEqual([(p["workout_id"], p["value"]) for p in series], [(w1.id, 116.67), (w2.id, None)])
        self.assertEqual(series[1]["set"], {"weight_lb": 100, "load_lb": 100, "reps": 15})
        self.assertEqual(series[1]["workout_day"], str(w2.workout_day))

    def test_series_best_set_is_the_most_reps_at_the_same_weight(self):
        self.log(1, [15, 12], [100, 100])  # only the 12 has an est. 1RM; the best set is the 15
        point = self.get()["series"][0]
        self.assertEqual(point["set"], {"weight_lb": 100, "load_lb": 100, "reps": 15})
        self.assertEqual(point["value"], 140)

    def test_series_keeps_a_zero_load_workout(self):
        self.log(1, [10, 12], [0, 0])
        data = self.get()
        self.assertEqual([(p["value"], p["set"]) for p in data["series"]],
                         [(None, {"weight_lb": 0, "load_lb": 0, "reps": 12})])
        self.assertIsNone(data["best_e1rm"])
        self.assertEqual(data["prs"], [])

    def test_null_series_values_change_no_pr_or_best(self):
        self.log(1, [5], [100])
        self.log(2, [15], [100])
        w3 = self.log(3, [5], [110])
        data = self.get()
        self.assertEqual([(p["workout_id"], p["kind"]) for p in data["prs"]], [(w3.id, "heaviest"), (w3.id, "e1rm")])
        self.assertEqual(data["best_e1rm"]["value"], 128.33)

    def test_series_keeps_a_legacy_bodyweight_workout_without_body_weight(self):
        pushup = Exercise.objects.create(name="Push Up Y", muscle_group="chest", body_weight_share=70)
        legacy = self._workout(1)
        PerformedExercise.objects.create(workout=legacy, exercise=pushup, sets=1, reps_per_set=[10],
                                         weights_per_set=[0], weight_unit="lb")
        PerformedExercise.objects.create(
            workout=self._workout(2), exercise=pushup, sets=2, reps_per_set=[15, 12], weights_per_set=[0, 0],
            weight_unit="lb", body_weight_used=180, body_weight_used_unit="lb")
        series = self.client.get(f"/api/exercises/{pushup.id}/records/").json()["series"]
        self.assertEqual([(p["value"], p["set"]) for p in series], [
            (None, {"weight_lb": 0, "load_lb": 0, "reps": 10}),
            (176.4, {"weight_lb": 0, "load_lb": 126, "reps": 15}),
        ])

    def test_series_keeps_a_time_only_cardio_workout_with_a_null_value(self):
        w1, w2 = self._workout(1), self._workout(2)
        PerformedExercise.objects.create(workout=w1, exercise=self.run, sets=0, reps_per_set=[], weights_per_set=[],
                                         duration_sec=1500, distance=5, distance_unit="km")
        PerformedExercise.objects.create(workout=w2, exercise=self.run, sets=0, reps_per_set=[], weights_per_set=[],
                                         duration_sec=1200)
        data = self.client.get(f"/api/exercises/{self.run.id}/records/").json()
        self.assertEqual([(p["workout_id"], p["value"]) for p in data["series"]], [(w1.id, 5), (w2.id, None)])
        self.assertEqual(data["prs"], [])

    def test_other_users_excluded(self):
        self.log(1, [5], [100])
        self.log(2, [5], [300], user=self.other)
        self.log(3, [5], [120])
        self.assertEqual([p[3] for p in self.prs()], [100, 116.67])
        self.client.force_authenticate(self.other)
        self.assertEqual(self.get()["prs"], [])

    def test_cardio_distance_and_pace_prs(self):
        self.cardio(1, 1800, "3.10", "mi")
        self.cardio(2, 1500, "2.50", "mi")  # 600 s/mi: slower than 580.6
        w3 = self.cardio(3, 1800, "3.50", "mi")
        prs = self.prs(self.run)
        self.assertIn((w3.id, "distance", 3.5, 3.1, "mi"), prs)
        self.assertIn((w3.id, "pace", 514, 581, "mi"), prs)
        data = self.get(self.run)
        self.assertIsNone(data["best_e1rm"])
        self.assertEqual(data["series_unit"], "km")
        self.assertEqual(len(data["series"]), 3)

    def test_cardio_never_pr_for_duration_alone_or_without_distance(self):
        self.cardio(1, 1800)
        self.cardio(2, 3600, "3.00", "mi")  # first with a distance: not a PR
        self.cardio(3, 7200)
        self.assertEqual(self.prs(self.run), [])

    def test_cardio_mixed_units_converted(self):
        self.cardio(1, 1620, "3.00", "mi")  # 4.83 km, 540 s/mi
        w2 = self.cardio(2, 1800, "5.00", "km")  # 360 s/km = 579 s/mi: slower
        self.assertEqual(self.prs(self.run), [(w2.id, "distance", 5.0, 4.83, "km")])

    def test_cardio_gain_invisible_at_display_precision_is_no_pr(self):
        self.cardio(1, 1800, "3.11", "mi")  # 5.005 km -> 5.01 km
        self.cardio(2, 1900, "5.01", "km")  # slower pace too
        self.assertEqual(self.prs(self.run), [])

    def test_weight_gain_invisible_at_display_precision_is_no_pr(self):
        self.log(1, [5], [220.45])  # 99.99 kg
        self.log(2, [5], [100], unit="kg")  # 220.46 lb: shown as 100 kg vs 100 kg
        self.assertEqual(self.prs(), [])

    def test_zero_rep_set_never_heaviest(self):
        self.log(1, [5], [100])
        self.log(2, [5, 0], [100, 300])
        self.assertEqual(self.prs(), [])

    def test_cardio_distance_without_duration_ignored(self):
        self.cardio(1, 1800, "5.00", "km")
        PerformedExercise.objects.create(
            workout=self._workout(2), exercise=self.run, sets=0, reps_per_set=[], weights_per_set=[],
            duration_sec=None, distance="6.00", distance_unit="km",
        )
        self.assertEqual(self.prs(self.run), [])

    def test_cardio_pace_equal_at_whole_seconds_is_no_pr(self):
        self.cardio(1, 1741, "3.00", "mi")  # 580.3 s/mi
        self.cardio(2, 1740, "3.00", "mi")  # 580.0 s/mi: both 9:40/mi
        self.assertEqual(self.prs(self.run), [])

    def test_cardio_two_entries_in_one_workout_use_best_of_each(self):
        self.cardio(1, 1800, "3.00", "mi")  # 600 s/mi
        w2 = self._workout(2)
        for duration, distance in ((500, "1.00"), (2400, "4.00")):
            PerformedExercise.objects.create(
                workout=w2, exercise=self.run, sets=0, reps_per_set=[], weights_per_set=[],
                duration_sec=duration, distance=distance, distance_unit="mi",
            )
        self.assertEqual(self.prs(self.run), [
            (w2.id, "distance", 4.0, 3.0, "mi"),
            (w2.id, "pace", 500, 600, "mi"),
        ])


class BodyWeightAPITests(APITestCase):
    url = "/api/body-weight/"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.client.force_authenticate(self.user)

    def add(self, date, weight, unit="lb"):
        return self.client.post(self.url, {"date": date, "weight": weight, "weight_unit": unit}, format="json")

    def test_create_returns_entry_in_entered_unit(self):
        res = self.add("2026-12-01", 80.4, "kg")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["date"], "2026-12-01")
        self.assertEqual(res.json()["weight"], 80.4)
        self.assertEqual(res.data["weight_unit"], "kg")
        self.assertIn("id", res.data)

    def test_same_day_replaces(self):
        first = self.add("2026-12-01", 180.0, "lb")
        res = self.add("2026-12-01", 81.2, "kg")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["id"], first.data["id"])
        listed = self.client.get(self.url).json()
        self.assertEqual(len(listed), 1)
        self.assertEqual((listed[0]["weight"], listed[0]["weight_unit"]), (81.2, "kg"))

    def test_list_newest_first(self):
        self.add("2026-11-01", 180)
        self.add("2026-12-01", 178)
        self.add("2026-11-15", 179)
        dates = [e["date"] for e in self.client.get(self.url).data]
        self.assertEqual(dates, ["2026-12-01", "2026-11-15", "2026-11-01"])

    def test_delete(self):
        entry = self.add("2026-12-01", 180).data
        res = self.client.delete(f"{self.url}{entry['id']}/")
        self.assertEqual(res.status_code, 204)
        self.assertEqual(self.client.get(self.url).data, [])

    def test_user_scoped(self):
        entry = self.add("2026-12-01", 180).data
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).data, [])
        self.assertEqual(self.client.delete(f"{self.url}{entry['id']}/").status_code, 404)
        # other user's same date is their own entry, not a replace
        self.assertEqual(self.add("2026-12-01", 150).status_code, 201)
        self.client.force_authenticate(self.user)
        self.assertEqual(self.client.get(self.url).json()[0]["weight"], 180.0)

    def test_invalid_weight_rejected(self):
        for bad in (0, -5, "abc", 80.25, None, 10000):
            res = self.add("2026-12-01", bad)
            self.assertEqual(res.status_code, 400, f"{bad}: {res.data}")
        self.assertEqual(self.add("2026-12-01", 80, "stone").status_code, 400)
        self.assertEqual(self.client.post(self.url, {"weight": 80, "weight_unit": "kg"}, format="json").status_code, 400)
        self.assertEqual(self.add("2099-01-01", 80).status_code, 400)  # future date
        self.assertEqual(self.client.get(self.url).data, [])

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)


class BodyweightLoadAPITests(APITestCase):
    """Bodyweight Exercises: Body Weight Used snapshotted on create (ADR 0003); load = share × BW + added."""
    url = "/api/workouts/"

    def setUp(self):
        from .models import BodyWeightEntry
        self.Entry = BodyWeightEntry
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.pullup = Exercise.objects.create(name="Pull Up X", muscle_group="back", body_weight_share=100)
        self.pushup = Exercise.objects.create(name="Push Up X", muscle_group="chest", body_weight_share=70)
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.client.force_authenticate(self.user)

    def entry(self, day, weight, unit="lb", user=None):
        return self.Entry.objects.create(user=user or self.user, date=day, weight=weight, weight_unit=unit)

    def _pe(self, exercise, weights=(0, 0), reps=(10, 10), unit="lb", **extra):
        return {"exercise_id": exercise.id, "sets": len(reps), "reps_per_set": list(reps),
                "weights_per_set": list(weights), "weight_unit": unit, **extra}

    def _post(self, items, date="2026-12-08T15:00:00Z"):
        res = self.client.post(self.url, {"name": "W", "date": date, "total_volume": 0, "performed_exercises": items},
                               format="json")
        self.assertEqual(res.status_code, 201, res.data)
        return res

    def _rows(self, res):
        return list(PerformedExercise.objects.filter(workout_id=res.data["id"]).order_by("id"))

    def test_snapshot_uses_latest_entry_on_or_before_workout_date(self):
        from datetime import date
        self.entry(date(2026, 11, 1), 190)
        self.entry(date(2026, 12, 8), 195)
        self.entry(date(2026, 12, 9), 200)  # after the workout: not used
        self.entry(date(2026, 12, 10), 999, user=self.other)
        res = self._post([self._pe(self.pullup)])
        pe = self._rows(res)[0]
        self.assertEqual((float(pe.body_weight_used), pe.body_weight_used_unit), (195.0, "lb"))
        detail = self.client.get(f"{self.url}{res.data['id']}/").data["performed_exercises"][0]
        self.assertEqual((detail["body_weight_used"], detail["body_weight_used_unit"]), (195.0, "lb"))
        self.assertEqual(detail["exercise"]["body_weight_share"], 100)
        history = self.client.get(f"/api/exercises/{self.pullup.id}/history/").data[0]
        self.assertEqual((history["body_weight_used"], history["body_weight_used_unit"]), (195.0, "lb"))

    def test_past_dated_workout_uses_entry_of_then(self):
        from datetime import date
        self.entry(date(2026, 10, 1), 180)
        self.entry(date(2026, 12, 1), 195)
        pe = self._rows(self._post([self._pe(self.pullup)], date="2026-11-15T12:00:00Z"))[0]
        self.assertEqual(float(pe.body_weight_used), 180.0)

    def test_no_entry_means_null_and_logged_weight_only(self):
        from datetime import date
        self.entry(date(2026, 12, 20), 195)  # only later than the workout
        res = self._post([self._pe(self.pullup, weights=(25, 25))])
        pe = self._rows(res)[0]
        self.assertIsNone(pe.body_weight_used)
        self.assertIsNone(pe.body_weight_used_unit)
        self.assertEqual(res.data["total_volume"], 500)

    def test_client_sent_value_ignored(self):
        res = self._post([self._pe(self.pullup, body_weight_used=150, body_weight_used_unit="kg")])
        self.assertIsNone(self._rows(res)[0].body_weight_used)
        from datetime import date
        self.entry(date(2026, 12, 1), 195)
        res = self._post([self._pe(self.pullup, body_weight_used=150, body_weight_used_unit="kg")])
        pe = self._rows(res)[0]
        self.assertEqual((float(pe.body_weight_used), pe.body_weight_used_unit), (195.0, "lb"))

    def test_non_bodyweight_rows_never_get_one(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 195)
        res = self._post([self._pe(self.bench, weights=(100, 100), body_weight_used=150)])
        self.assertIsNone(self._rows(res)[0].body_weight_used)
        self.assertEqual(res.data["total_volume"], 2000)

    def test_later_entry_edit_or_delete_doesnt_change_it(self):
        from datetime import date
        e = self.entry(date(2026, 12, 1), 195)
        res = self._post([self._pe(self.pullup)])
        e.weight = 210
        e.save()
        self.client.post("/api/body-weight/", {"date": "2026-12-01", "weight": 220, "weight_unit": "lb"}, format="json")
        pe = self._rows(res)[0]
        pe.refresh_from_db()
        self.assertEqual(float(pe.body_weight_used), 195.0)
        self.Entry.objects.all().delete()
        pe.refresh_from_db()
        self.assertEqual(float(pe.body_weight_used), 195.0)
        self.assertEqual(Workout.objects.get(id=res.data["id"]).total_volume, 3900)

    def test_total_volume_uses_share_body_weight_and_added(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 200)
        # pull-ups: 10 × (200 + 25) + 10 × 200 = 4250; push-ups 70%: 20 × 140 = 2800; bench 10 × 100
        res = self._post([self._pe(self.pullup, weights=(25, 0)), self._pe(self.pushup, weights=(0,), reps=(20,)),
                          self._pe(self.bench, weights=(100,), reps=(10,))])
        self.assertEqual(res.data["total_volume"], 4250 + 2800 + 1000)

    def test_kg_entry_with_lb_sets(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 90, "kg")  # 198.416 lb
        res = self._post([self._pe(self.pullup, weights=(10,), reps=(10,), unit="lb")])
        self.assertEqual(res.data["total_volume"], round(10 * (90 / 0.45359237 + 10)))
        # lb entry with kg sets: 10 × (200 lb → 90.718 kg + 5 kg) in lb
        self.Entry.objects.all().delete()
        self.entry(date(2026, 12, 1), 200)
        res = self._post([self._pe(self.pullup, weights=(5,), reps=(10,), unit="kg")])
        self.assertEqual(res.data["total_volume"], round(10 * (200 + 5 / 0.45359237)))

    def test_legacy_row_counts_logged_weight(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 200)
        workout = Workout.objects.create(user=self.user, name="Old")
        PerformedExercise.objects.create(workout=workout, exercise=self.pullup, sets=1, reps_per_set=[10],
                                         weights_per_set=[195], weight_unit="lb")
        from .analytics import workout_volume_lb
        self.assertEqual(workout_volume_lb(workout.performed_exercises.all()), 1950)

    def test_standalone_performed_exercise_snapshots(self):
        from datetime import date, datetime, timezone as dt_tz
        self.entry(date(2026, 12, 1), 200)
        workout = Workout.objects.create(user=self.user, name="W", date=datetime(2026, 12, 8, 12, tzinfo=dt_tz.utc))
        res = self.client.post("/api/performed-exercises/", {
            "workout": workout.id, "body_weight_used": 120, **self._pe(self.pullup, weights=(10,), reps=(10,))},
            format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual((res.data["body_weight_used"], res.data["body_weight_used_unit"]), (200.0, "lb"))
        workout.refresh_from_db()
        self.assertEqual(workout.total_volume, 2100)
        res = self.client.post("/api/performed-exercises/", {
            "workout": workout.id, **self._pe(self.bench, weights=(10,), reps=(10,))}, format="json")
        self.assertIsNone(res.data["body_weight_used"])

    def test_analytics_use_load(self):
        from datetime import date
        from django.utils import timezone as tz
        self.entry(date(2000, 1, 1), 200)
        self._post([self._pe(self.pullup, weights=(0,), reps=(10,))], date=tz.now().isoformat())
        weekly = self.client.get("/api/analytics/weekly-volume/").json()
        self.assertEqual(round(weekly["weekly_volumes"][0]["totalVolume"]), 2000)

    def test_records_e1rm_uses_load(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 200)
        self._post([self._pe(self.pullup, weights=(0,), reps=(1,))])
        best = self.client.get(f"/api/exercises/{self.pullup.id}/records/").data["best_e1rm"]
        self.assertAlmostEqual(best["value"], 200, places=1)
        self.assertEqual((best["set"]["body_weight_used"], best["set"]["body_weight_used_unit"]), (200.0, "lb"))

    def test_records_best_set_without_body_weight_used(self):
        self._post([self._pe(self.bench, weights=(100,), reps=(1,))])
        best = self.client.get(f"/api/exercises/{self.bench.id}/records/").data["best_e1rm"]
        self.assertIsNone(best["set"]["body_weight_used"])

    def test_patch_to_bodyweight_exercise_snapshots_body_weight(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 195)
        pe = self._rows(self._post([self._pe(self.bench, weights=(0,), reps=(10,))]))[0]
        self.assertIsNone(pe.body_weight_used)
        res = self.client.patch(f"/api/performed-exercises/{pe.id}/", {"exercise_id": self.pullup.id}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        pe.refresh_from_db()
        self.assertEqual(float(pe.body_weight_used), 195.0)
        self.assertEqual(float(pe.workout.total_volume), 1950)
        self.client.patch(f"/api/performed-exercises/{pe.id}/", {"exercise_id": self.bench.id}, format="json")
        pe.refresh_from_db()
        self.assertIsNone(pe.body_weight_used)

    def test_patch_without_move_keeps_snapshot(self):
        from datetime import date
        self.entry(date(2026, 12, 1), 195)
        pe = self._rows(self._post([self._pe(self.pullup, weights=(0,), reps=(10,))]))[0]
        self.entry(date(2026, 12, 2), 150)
        self.client.patch(f"/api/performed-exercises/{pe.id}/", {"reps_per_set": [12]}, format="json")
        pe.refresh_from_db()
        self.assertEqual(float(pe.body_weight_used), 195.0)

    def test_create_custom_exercise_with_share(self):
        res = self.client.post("/api/exercises/", {"name": "Mine", "muscle_group": "back", "body_weight_share": 50},
                               format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["body_weight_share"], 50)
        self.assertEqual(Exercise.objects.get(id=res.data["id"]).body_weight_share, 50)

    def test_create_without_share_is_plain_strength(self):
        res = self.client.post("/api/exercises/", {"name": "Mine", "muscle_group": "back"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertIsNone(res.data["body_weight_share"])

    def test_create_share_validated(self):
        for bad in (0, 5, 55, 110, -10):
            res = self.client.post("/api/exercises/", {"name": f"Bad {bad}", "muscle_group": "back",
                                                       "body_weight_share": bad}, format="json")
            self.assertEqual(res.status_code, 400, bad)
            self.assertIn("body_weight_share", res.data["error"]["fields"])
        self.assertFalse(Exercise.objects.filter(name__startswith="Bad").exists())

    def test_create_share_rejected_for_cardio(self):
        res = self.client.post("/api/exercises/", {"name": "Run", "muscle_group": "legs", "category": "cardio",
                                                   "body_weight_share": 100}, format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("body_weight_share", res.data["error"]["fields"])
        self.assertFalse(Exercise.objects.filter(name="Run").exists())

    def test_share_cannot_change_on_update(self):
        res = self.client.post("/api/exercises/", {"name": "Mine", "muscle_group": "back", "body_weight_share": 50},
                               format="json")
        url = f"/api/exercises/{res.data['id']}/"
        for share in (70, None):
            self.assertEqual(self.client.patch(url, {"body_weight_share": share}, format="json").status_code, 400)
        plain = self.client.post("/api/exercises/", {"name": "Plain", "muscle_group": "back"}, format="json")
        self.assertEqual(self.client.patch(f"/api/exercises/{plain.data['id']}/", {"body_weight_share": 50},
                                           format="json").status_code, 400)
        # renames still work, and sending the unchanged share is harmless
        self.assertEqual(self.client.patch(url, {"name": "Mine 2", "body_weight_share": 50}, format="json").status_code, 200)
        self.assertEqual(self.client.patch(url, {"name": "Mine 3"}, format="json").status_code, 200)
        ex = Exercise.objects.get(id=res.data["id"])
        self.assertEqual((ex.name, ex.body_weight_share), ("Mine 3", 50))


class BodyweightRecordsAPITests(APITestCase):
    """Records of a Bodyweight Exercise: kinds reps / added / e1rm (on load), never heaviest."""

    def setUp(self):
        from .models import BodyWeightEntry
        self.Entry = BodyWeightEntry
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.pullup = Exercise.objects.create(name="Pull Up X", muscle_group="back", body_weight_share=100)
        self.pushup = Exercise.objects.create(name="Push Up X", muscle_group="chest", body_weight_share=70)
        self.client.force_authenticate(self.user)
        self.day = 0

    def entry(self, weight, unit="lb"):
        from datetime import date
        self.Entry.objects.update_or_create(user=self.user, date=date(2026, 1, 1),
                                            defaults={"weight": weight, "weight_unit": unit})

    def workout(self, reps, weights, unit="lb", exercise=None, legacy=False):
        """A workout of one row; `legacy` = created directly without a Body Weight Used."""
        from datetime import datetime, timezone as dt_tz
        self.day += 1
        when = datetime(2026, 2, self.day, 12, tzinfo=dt_tz.utc)
        pe = {"exercise_id": (exercise or self.pullup).id, "sets": len(reps), "reps_per_set": list(reps),
              "weights_per_set": list(weights), "weight_unit": unit}
        if legacy:
            w = Workout.objects.create(user=self.user, name="Old", date=when)
            PerformedExercise.objects.create(workout=w, exercise=exercise or self.pullup, sets=len(reps),
                                             reps_per_set=list(reps), weights_per_set=list(weights), weight_unit=unit)
            return w.id
        res = self.client.post("/api/workouts/", {"name": "W", "date": when.isoformat(), "total_volume": 0,
                                                  "performed_exercises": [pe]}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        return res.data["id"]

    def records(self, exercise=None):
        return self.client.get(f"/api/exercises/{(exercise or self.pullup).id}/records/").data

    def prs(self, kind, exercise=None):
        return [(p["workout_id"], p["value"], p["previous_best"], p["unit"])
                for p in self.records(exercise)["prs"] if p["kind"] == kind]

    def test_reps_pr_and_no_heaviest(self):
        self.entry(200)
        w1 = self.workout((8, 6), (0, 0))
        w2 = self.workout((10, 5), (0, 0))
        self.workout((10,), (0,))  # tie: no PR
        kinds = {p["kind"] for p in self.records()["prs"]}
        self.assertNotIn("heaviest", kinds)
        self.assertEqual(self.prs("reps"), [(w2, 10, 8, "reps")])
        self.assertNotIn(w1, [p["workout_id"] for p in self.records()["prs"]])  # first workout never a PR

    def test_added_pr_only_with_body_weight_used_and_added(self):
        self.entry(200)
        self.workout((5,), (300,), legacy=True)  # typed body weight: never counts as added
        self.workout((5,), (0,))  # no added weight: no added value
        w3 = self.workout((5,), (10,))  # first added value: not a PR
        w4 = self.workout((5,), (25,))
        self.assertEqual(self.prs("added"), [(w4, 25, 10, "lb")])
        self.assertNotIn(w3, [p[0] for p in self.prs("added")])

    def test_added_pr_kg_lb_mix(self):
        self.entry(200)
        self.workout((5,), (10,), unit="kg")  # 22.05 lb
        w2 = self.workout((5,), (25,), unit="lb")
        self.assertEqual(self.prs("added"), [(w2, 25, 22.05, "lb")])

    def test_legacy_rows_count_for_reps_and_e1rm(self):
        self.entry(100)
        self.workout((12,), (195,), legacy=True)  # e1rm 195 × 1.4 = 273
        w2 = self.workout((15,), (0,))  # reps PR; 15 reps: no e1rm
        w3 = self.workout((1,), (180,))  # load 280 > 273: e1rm PR
        self.assertEqual(self.prs("reps"), [(w2, 15, 12, "reps")])
        self.assertEqual(self.prs("e1rm"), [(w3, 280, 273, "lb")])
        self.assertEqual(self.prs("added"), [])

    def test_e1rm_on_load_with_kg_lb_mix(self):
        self.entry(80, "kg")  # 176.37 lb
        self.workout((1,), (0,), exercise=self.pushup)  # 0.7 × 176.37 = 123.46 lb
        self.entry(200)
        w2 = self.workout((1,), (5,), unit="kg", exercise=self.pushup)  # 0.7 × 200 + 11.02 = 151.02 lb
        prs = self.prs("e1rm", self.pushup)
        self.assertEqual(len(prs), 1)
        self.assertEqual(prs[0][0], w2)
        self.assertAlmostEqual(prs[0][1], 140 + 5 / 0.45359237, places=1)
        self.assertAlmostEqual(prs[0][2], 0.7 * 80 / 0.45359237, places=1)
        best = self.records(self.pushup)["best_e1rm"]
        self.assertEqual(best["set"], {"weight": 5.0, "reps": 1, "weight_unit": "kg", "body_weight_share": 70,
                                       "body_weight_used": 200.0, "body_weight_used_unit": "lb"})

    def test_plain_strength_still_emits_heaviest(self):
        bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.workout((5,), (100,), exercise=bench)
        w2 = self.workout((5,), (110,), exercise=bench)
        self.assertEqual(self.prs("heaviest", bench), [(w2, 110, 100, "lb")])
        self.assertEqual(self.prs("reps", bench), [])
        self.assertIsNone(self.records(bench)["best_e1rm"]["set"]["body_weight_share"])


class BodyweightShareValidationTests(TestCase):
    def test_share_step_range_and_not_cardio(self):
        from django.core.exceptions import ValidationError
        json_fields = ["primaryMuscles", "secondaryMuscles", "instructions", "images"]
        for ok in (None, 10, 50, 100):
            Exercise(name="A", muscle_group="back", body_weight_share=ok).full_clean(exclude=json_fields)
        for bad in (0, 5, 15, 110):
            with self.assertRaises(ValidationError, msg=bad):
                Exercise(name="A", muscle_group="back", body_weight_share=bad).full_clean(exclude=json_fields)
        with self.assertRaises(ValidationError):
            Exercise(name="Run", muscle_group="legs", category="cardio", body_weight_share=100).full_clean(exclude=json_fields)


class PullupsBodyweightMigrationTests(TestCase):
    def run_migration(self):
        import_module('workouts.migrations.0018_pullups_bodyweight').set_shares(django_apps, None)

    def test_flags_catalog_pullups_only(self):
        user = User.objects.create_user(username="m", password="p")
        catalog = Exercise.objects.create(name="Pullups", muscle_group="back")
        custom = Exercise.objects.create(name="Pullups", muscle_group="back", is_custom=True, owner=user)
        other = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.run_migration()
        for ex in (catalog, custom, other):
            ex.refresh_from_db()
        self.assertEqual((catalog.body_weight_share, custom.body_weight_share, other.body_weight_share), (100, None, None))
        import_module('workouts.migrations.0018_pullups_bodyweight').clear_shares(django_apps, None)
        catalog.refresh_from_db()
        self.assertIsNone(catalog.body_weight_share)

    def test_missing_name_skipped(self):
        Exercise.objects.filter(name="Pullups").delete()
        self.run_migration()  # no error


class CatalogBodyweightSharesMigrationTests(TestCase):
    migration = 'workouts.migrations.0019_catalog_bodyweight_shares'

    def run_migration(self):
        import_module(self.migration).set_shares(django_apps, None)

    def test_sets_shares_by_name_catalog_only(self):
        user = User.objects.create_user(username="m", password="p")
        expected = {"Chin-Up": 100, "Parallel Bar Dip": 100, "Bodyweight Squat": 90, "Pushups": 70,
                    "Inverted Row": 60, "Incline Push-Up": 50, "Sit-Up": 50, "Hanging Leg Raise": 40,
                    "Crunches": 30, "Bench Dips": 70}
        catalog = {name: Exercise.objects.create(name=name, muscle_group="core") for name in expected}
        excluded = [Exercise.objects.create(name=n, muscle_group="core")
                    for n in ("Plank", "Band Assisted Pull-Up", "Dip Machine", "Burpees")]
        custom = Exercise.objects.create(name="Pushups", muscle_group="chest", is_custom=True, owner=user)
        pullups = Exercise.objects.create(name="Pullups", muscle_group="back", body_weight_share=100)
        self.run_migration()
        self.run_migration()  # idempotent
        for name, share in expected.items():
            catalog[name].refresh_from_db()
            self.assertEqual(catalog[name].body_weight_share, share, name)
        for ex in excluded + [custom]:
            ex.refresh_from_db()
            self.assertIsNone(ex.body_weight_share, ex.name)

        import_module(self.migration).clear_shares(django_apps, None)
        for ex in catalog.values():
            ex.refresh_from_db()
            self.assertIsNone(ex.body_weight_share, ex.name)
        pullups.refresh_from_db()
        self.assertEqual(pullups.body_weight_share, 100)  # owned by 0018

    def test_missing_names_skipped(self):
        self.run_migration()  # empty catalog: no error

    def test_shares_valid(self):
        shares = import_module(self.migration).SHARES
        self.assertTrue(all(s in range(10, 101, 10) for s in shares.values()))


class FriendRequestAPITests(APITestCase):
    """Friend Request lifecycle and Friendship management (social-feed 01)."""

    def setUp(self):
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="Noah", password="pw")
        self.sam = User.objects.create_user(username="sam", password="pw")
        self.client.force_authenticate(self.me)

    def as_(self, user):
        self.client.force_authenticate(user)

    def send(self, username):
        return self.client.post("/api/friend-requests/", {"username": username}, format="json")

    def overview(self):
        res = self.client.get("/api/friends/")
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()

    def friend_names(self):
        return [u["username"] for u in self.overview()["friends"]]

    def befriend(self, a, b):
        self.as_(a)
        req = self.send(b.username).json()["request"]
        self.as_(b)
        self.assertEqual(self.client.post(f"/api/friend-requests/{req['id']}/accept/").status_code, 200)

    def test_send_is_case_insensitive_and_shows_on_both_sides(self):
        res = self.send("nOaH")
        self.assertEqual(res.status_code, 201, res.data)
        body = res.json()
        self.assertEqual(body["status"], "requested")
        self.assertEqual(body["request"]["to"], {"id": self.noah.id, "username": "Noah"})
        out = self.overview()
        self.assertEqual([r["to"]["username"] for r in out["outgoing"]], ["Noah"])
        self.assertEqual(out["incoming"], [])
        self.assertEqual(out["friends"], [])
        self.as_(self.noah)
        inc = self.overview()["incoming"]
        self.assertEqual(len(inc), 1)
        self.assertEqual(inc[0]["from"], {"id": self.me.id, "username": "lifter"})
        self.assertEqual(set(inc[0]), {"id", "from", "created_at"})

    def test_public_user_shape_only(self):
        self.befriend(self.me, self.noah)
        self.as_(self.me)
        self.assertEqual(self.overview()["friends"], [{"id": self.noah.id, "username": "Noah"}])

    def test_unknown_self_blank_errors(self):
        res = self.send("nobody")
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.data["error"]["message"], "No user with that username")
        res = self.send("LIFTER")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["error"]["message"], "That's you")
        self.assertEqual(self.send("  ").status_code, 400)
        self.assertEqual(self.client.post("/api/friend-requests/", {}, format="json").status_code, 400)
        self.assertEqual(self.overview()["outgoing"], [])

    def test_partial_username_does_not_match(self):
        self.assertEqual(self.send("noa").status_code, 404)

    def test_already_friends_error(self):
        self.befriend(self.me, self.noah)
        self.as_(self.me)
        res = self.send("noah")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["error"]["code"], "already_friends")
        self.assertIn("already friends", res.data["error"]["message"])

    def test_repeat_send_is_idempotent(self):
        first = self.send("noah").json()
        res = self.send("Noah")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "pending")
        self.assertEqual(res.json()["request"]["id"], first["request"]["id"])
        self.assertEqual(len(self.overview()["outgoing"]), 1)

    def test_crossing_request_forms_friendship_at_once(self):
        self.send("noah")
        self.as_(self.noah)
        res = self.send("lifter")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json(), {"status": "friends", "user": {"id": self.me.id, "username": "lifter"}})
        out = self.overview()
        self.assertEqual((out["incoming"], out["outgoing"]), ([], []))
        self.assertEqual(self.friend_names(), ["lifter"])
        self.as_(self.me)
        out = self.overview()
        self.assertEqual((out["incoming"], out["outgoing"]), ([], []))
        self.assertEqual(self.friend_names(), ["Noah"])

    def test_accept_forms_friendship_for_both(self):
        req = self.send("noah").json()["request"]
        self.as_(self.noah)
        res = self.client.post(f"/api/friend-requests/{req['id']}/accept/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "friends", "user": {"id": self.me.id, "username": "lifter"}})
        self.assertEqual(self.friend_names(), ["lifter"])
        self.assertEqual(self.overview()["incoming"], [])
        self.as_(self.me)
        self.assertEqual(self.friend_names(), ["Noah"])
        self.assertEqual(self.overview()["outgoing"], [])

    def test_only_recipient_can_accept_or_decline(self):
        req = self.send("noah").json()["request"]
        for user in (self.me, self.sam):
            self.as_(user)
            self.assertEqual(self.client.post(f"/api/friend-requests/{req['id']}/accept/").status_code, 404)
            self.assertEqual(self.client.post(f"/api/friend-requests/{req['id']}/decline/").status_code, 404)
        self.as_(self.me)
        self.assertEqual(self.friend_names(), [])
        self.assertEqual(len(self.overview()["outgoing"]), 1)

    def test_decline_is_silent_and_sender_may_ask_again(self):
        req = self.send("noah").json()["request"]
        self.as_(self.noah)
        self.assertEqual(self.client.post(f"/api/friend-requests/{req['id']}/decline/").status_code, 204)
        self.assertEqual(self.overview()["incoming"], [])
        self.as_(self.me)
        out = self.overview()
        self.assertEqual((out["outgoing"], out["friends"]), ([], []))
        res = self.send("noah")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["status"], "requested")

    def test_cancel_sender_only(self):
        req = self.send("noah").json()["request"]
        for user in (self.noah, self.sam):
            self.as_(user)
            self.assertEqual(self.client.delete(f"/api/friend-requests/{req['id']}/").status_code, 404)
        self.as_(self.me)
        self.assertEqual(self.client.delete(f"/api/friend-requests/{req['id']}/").status_code, 204)
        self.assertEqual(self.overview()["outgoing"], [])
        self.as_(self.noah)
        self.assertEqual(self.overview()["incoming"], [])
        self.as_(self.me)
        self.assertEqual(self.client.delete(f"/api/friend-requests/{req['id']}/").status_code, 404)

    def test_unfriend_removes_for_both(self):
        self.befriend(self.me, self.noah)
        self.befriend(self.me, self.sam)
        self.as_(self.noah)
        self.assertEqual(self.client.delete(f"/api/friends/{self.me.id}/").status_code, 204)
        self.assertEqual(self.friend_names(), [])
        self.as_(self.me)
        self.assertEqual(self.friend_names(), ["sam"])
        # not friends (any more) / self → 404
        self.assertEqual(self.client.delete(f"/api/friends/{self.noah.id}/").status_code, 404)
        self.assertEqual(self.client.delete(f"/api/friends/{self.me.id}/").status_code, 404)
        # may become friends again
        self.assertEqual(self.send("noah").status_code, 201)

    def test_friends_listed_by_username(self):
        self.befriend(self.me, self.sam)
        self.befriend(self.me, self.noah)
        self.as_(self.me)
        alex = User.objects.create_user(username="alex", password="pw")
        self.befriend(self.me, alex)
        self.as_(self.me)
        self.assertEqual(self.friend_names(), ["alex", "Noah", "sam"])

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/friends/").status_code, 401)
        self.assertEqual(self.send("noah").status_code, 401)

    def test_existing_endpoints_stay_owner_only_for_friends(self):
        self.befriend(self.me, self.noah)
        workout = Workout.objects.create(user=self.noah, name="Chest Workout")
        self.as_(self.me)
        self.assertEqual(self.client.get(f"/api/workouts/{workout.id}/").status_code, 404)
        self.assertEqual(self.client.get("/api/workouts/").json(), [])


class FriendshipCheckTests(TestCase):
    def test_is_self_or_friend(self):
        from .services.friendship_service import FriendshipService, is_self_or_friend
        a = User.objects.create_user(username="a", password="pw")
        b = User.objects.create_user(username="b", password="pw")
        self.assertTrue(is_self_or_friend(a, a))
        self.assertFalse(is_self_or_friend(a, b))
        FriendshipService.make_friends(b, a)
        self.assertTrue(is_self_or_friend(a, b))
        self.assertTrue(is_self_or_friend(b, a))
        FriendshipService.unfriend(a, b.id)
        self.assertFalse(is_self_or_friend(b, a))


class FriendRequestEdgeCaseTests(APITestCase):
    def setUp(self):
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.client.force_authenticate(self.me)

    def test_exact_case_wins_when_names_differ_only_in_case(self):
        upper = User.objects.create_user(username="Bob", password="pw")
        lower = User.objects.create_user(username="bob", password="pw")
        res = self.client.post("/api/friend-requests/", {"username": "bob"}, format="json")
        self.assertEqual(res.json()["request"]["to"]["id"], lower.id)
        res = self.client.post("/api/friend-requests/", {"username": "Bob"}, format="json")
        self.assertEqual(res.json()["request"]["to"]["id"], upper.id)
        # the sender's own exact name never resolves to the look-alike
        self.client.force_authenticate(lower)
        self.assertEqual(self.client.post("/api/friend-requests/", {"username": "bob"}, format="json").status_code, 400)

    def test_accept_after_cancel_is_404_and_forms_nothing(self):
        noah = User.objects.create_user(username="noah", password="pw")
        req = self.client.post("/api/friend-requests/", {"username": "noah"}, format="json").json()["request"]
        self.client.delete(f"/api/friend-requests/{req['id']}/")
        self.client.force_authenticate(noah)
        self.assertEqual(self.client.post(f"/api/friend-requests/{req['id']}/accept/").status_code, 404)
        self.assertEqual(self.client.get("/api/friends/").json()["friends"], [])


class FeedAPITests(APITestCase):
    """Feed of workout summaries (social-feed 02): own + friends only, all history, ordered, paged."""
    url = "/api/feed/"

    def setUp(self):
        from datetime import datetime, timezone as tz
        from .services.friendship_service import FriendshipService
        self.dt = lambda day, hour=12: datetime(2026, 12, day, hour, tzinfo=tz.utc)
        self.Friends = FriendshipService
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.stranger = User.objects.create_user(username="stranger", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.pullup = Exercise.objects.create(name="Pull Up F", muscle_group="back", body_weight_share=100)
        self.run = Exercise.objects.create(name="Run F", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.me)

    def workout(self, user, day, hour=12, name="W", volume=0):
        return Workout.objects.create(user=user, date=self.dt(day, hour), name=name, total_volume=volume)

    def befriend(self, a, b):
        self.Friends.make_friends(a, b)

    def get(self, page=None):
        res = self.client.get(self.url, {"page": page} if page is not None else {})
        self.assertEqual(res.status_code, 200, getattr(res, "data", None))
        return res.data

    def ids(self, data):
        return [item["workout_id"] for item in data["results"]]

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_own_and_friends_workouts_never_strangers(self):
        mine = self.workout(self.me, 3)
        friends = self.workout(self.noah, 4)
        self.workout(self.stranger, 5)
        self.befriend(self.me, self.noah)
        data = self.get()
        self.assertEqual(self.ids(data), [friends.id, mine.id])
        self.assertTrue(data["has_friends"])
        self.assertEqual(data["results"][0]["user"], {"id": self.noah.id, "username": "noah"})

    def test_no_friends_shows_only_own(self):
        mine = self.workout(self.me, 3)
        self.workout(self.noah, 4)
        data = self.get()
        self.assertEqual(self.ids(data), [mine.id])
        self.assertFalse(data["has_friends"])

    def test_pending_request_is_not_friendship(self):
        from .models import FriendRequest
        FriendRequest.objects.create(from_user=self.me, to_user=self.noah)
        self.workout(self.noah, 4)
        self.assertEqual(self.ids(self.get()), [])

    def test_history_from_before_the_friendship_is_included(self):
        old = self.workout(self.noah, 1)
        self.befriend(self.noah, self.me)
        self.assertEqual(self.ids(self.get()), [old.id])

    def test_unfriend_hides_both_ways(self):
        mine = self.workout(self.me, 3)
        theirs = self.workout(self.noah, 4)
        self.befriend(self.me, self.noah)
        self.Friends.unfriend(self.noah, self.me.id)
        self.assertEqual(self.ids(self.get()), [mine.id])
        self.client.force_authenticate(self.noah)
        self.assertEqual(self.ids(self.get()), [theirs.id])

    def test_deleted_workout_is_gone(self):
        self.befriend(self.me, self.noah)
        w = self.workout(self.noah, 4)
        keep = self.workout(self.noah, 3)
        self.client.force_authenticate(self.noah)
        self.assertEqual(self.client.delete(f"/api/workouts/{w.id}/").status_code, 204)
        self.client.force_authenticate(self.me)
        self.assertEqual(self.ids(self.get()), [keep.id])

    def test_order_newest_date_then_id(self):
        self.befriend(self.me, self.noah)
        a = self.workout(self.me, 2)
        b = self.workout(self.noah, 5, hour=9)
        c = self.workout(self.me, 5, hour=18)
        d = self.workout(self.noah, 5, hour=18)  # same datetime as c: higher id first
        self.assertEqual(self.ids(self.get()), [d.id, c.id, b.id, a.id])

    def test_pages_of_20_with_next(self):
        self.befriend(self.me, self.noah)
        made = [self.workout(self.me if i % 2 else self.noah, 1 + i % 28, hour=i % 24) for i in range(45)]
        expected = [w.id for w in sorted(made, key=lambda w: (w.date, w.id), reverse=True)]
        p1 = self.get()
        self.assertEqual(self.ids(p1), expected[:20])
        self.assertEqual(p1["next"], 2)
        p2 = self.get(2)
        self.assertEqual(self.ids(p2), expected[20:40])
        self.assertEqual(p2["next"], 3)
        p3 = self.get(3)
        self.assertEqual(self.ids(p3), expected[40:])
        self.assertIsNone(p3["next"])
        self.assertEqual(self.get(4)["results"], [])

    def test_exactly_20_has_no_next(self):
        for i in range(20):
            self.workout(self.me, 1 + i)
        data = self.get()
        self.assertEqual(len(data["results"]), 20)
        self.assertIsNone(data["next"])

    def test_bad_page_is_400(self):
        for bad in ("0", "-1", "x", "100001", "100000000000000000000"):
            res = self.client.get(self.url, {"page": bad})
            self.assertEqual(res.status_code, 400, bad)

    def test_item_fields_counts_volume_cardio_and_no_body_weight(self):
        from datetime import date
        from .models import BodyWeightEntry
        self.befriend(self.me, self.noah)
        BodyWeightEntry.objects.create(user=self.noah, date=date(2026, 12, 1), weight=180, weight_unit="lb")
        self.client.force_authenticate(self.noah)
        res = self.client.post("/api/workouts/", {
            "name": "Chest and Back Workout", "date": "2026-12-04T15:00:00Z", "total_volume": 0,
            "performed_exercises": [
                {"exercise_id": self.bench.id, "sets": 3, "reps_per_set": [10, 8, 8],
                 "weights_per_set": [60, 60, 60], "weight_unit": "kg"},
                {"exercise_id": self.pullup.id, "sets": 2, "reps_per_set": [10, 10],
                 "weights_per_set": [0, 25], "weight_unit": "lb"},
                {"exercise_id": self.run.id, "sets": 0, "reps_per_set": [], "weights_per_set": [],
                 "duration_sec": 1800},
            ],
        }, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.client.force_authenticate(self.me)
        item = self.get()["results"][0]
        self.assertEqual(set(item), {"workout_id", "user", "date", "workout_day", "name", "exercise_count", "total_sets",
                                     "total_volume", "cardio_duration_sec", "prs", "headline", "muscles", "kudos_count", "kudoed_by_me",
                                     "reactions", "my_reaction", "comment_count", "latest_comment", "is_own", "saved_at", "reacted_by"})
        self.assertEqual(item["workout_id"], res.data["id"])
        self.assertEqual(item["name"], "Chest and Back Workout")
        self.assertEqual(item["exercise_count"], 3)
        self.assertEqual(item["total_sets"], 5)
        self.assertEqual(item["cardio_duration_sec"], 1800)
        self.assertEqual(item["total_volume"], 3689)  # 26 × 60 kg + 10 × 25 lb: none of the 180 lb body weight
        self.assertNotIn("body_weight", str(self.client.get(self.url).content))

    def test_empty_workout_counts_zero(self):
        self.workout(self.me, 3)
        item = self.get()["results"][0]
        self.assertEqual((item["exercise_count"], item["total_sets"], item["cardio_duration_sec"]), (0, 0, 0))


class InviteLinkAPITests(APITestCase):
    """Invite Link: get once, reset invalidates, redeem outcomes (social-feed 06)."""

    def setUp(self):
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.client.force_authenticate(self.me)

    def token(self):
        res = self.client.get("/api/invite-link/")
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()["token"]

    def redeem(self, token):
        res = self.client.post(f"/api/invite-link/{token}/redeem/")
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()

    def friend_ids(self):
        return [u["id"] for u in self.client.get("/api/friends/").json()["friends"]]

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/invite-link/").status_code, 401)
        self.assertEqual(self.client.post("/api/invite-link/x/redeem/").status_code, 401)

    def test_get_creates_once_and_is_per_user(self):
        t = self.token()
        self.assertTrue(len(t) >= 20)
        self.assertEqual(self.token(), t)
        self.client.force_authenticate(self.noah)
        self.assertNotEqual(self.token(), t)

    def test_redeem_forms_friendship_both_sides(self):
        t = self.token()
        self.client.force_authenticate(self.noah)
        body = self.redeem(t)
        self.assertEqual(body, {"status": "friends", "user": {"id": self.me.id, "username": "lifter"}})
        self.assertEqual(self.friend_ids(), [self.me.id])
        self.client.force_authenticate(self.me)
        self.assertEqual(self.friend_ids(), [self.noah.id])

    def test_redeem_clears_pending_requests_between_them(self):
        t = self.token()
        self.client.post("/api/friend-requests/", {"username": "noah"}, format="json")
        self.client.force_authenticate(self.noah)
        self.assertEqual(self.redeem(t)["status"], "friends")
        overview = self.client.get("/api/friends/").json()
        self.assertEqual(overview["incoming"], [])

    def test_already_friends(self):
        t = self.token()
        self.client.force_authenticate(self.noah)
        self.redeem(t)
        body = self.redeem(t)
        self.assertEqual(body["status"], "already_friends")
        self.assertEqual(body["user"]["username"], "lifter")
        self.assertEqual(self.friend_ids(), [self.me.id])

    def test_own_link(self):
        body = self.redeem(self.token())
        self.assertEqual(body["status"], "own_link")
        self.assertEqual(self.friend_ids(), [])

    def test_invalid_token(self):
        self.token()
        self.assertEqual(self.redeem("nope-not-a-token"), {"status": "invalid", "user": None})
        self.assertEqual(self.friend_ids(), [])

    def test_reset_invalidates_old_token_at_once(self):
        old = self.token()
        res = self.client.post("/api/invite-link/reset/")
        self.assertEqual(res.status_code, 200)
        new = res.json()["token"]
        self.assertNotEqual(new, old)
        self.assertEqual(self.token(), new)
        self.client.force_authenticate(self.noah)
        self.assertEqual(self.redeem(old)["status"], "invalid")
        self.assertEqual(self.friend_ids(), [])
        self.assertEqual(self.redeem(new)["status"], "friends")

    def test_profile_endpoint_does_not_expose_token(self):
        self.token()
        self.assertNotIn("invite_token", self.client.get("/api/profile/").json())

    def test_deactivated_owner_link_is_invalid(self):
        t = self.token()
        self.me.is_active = False
        self.me.save()
        self.client.force_authenticate(self.noah)
        self.assertEqual(self.redeem(t), {"status": "invalid", "user": None})


class FriendWorkoutAPITests(APITestCase):
    """Friend's read-only workout view (social-feed 03): self/friend only (stranger 404), no Body Weight Used."""

    def setUp(self):
        from datetime import date
        from .models import BodyWeightEntry
        from .services.friendship_service import FriendshipService
        self.Friends = FriendshipService
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.stranger = User.objects.create_user(username="stranger", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.pullup = Exercise.objects.create(name="Pull Up V", muscle_group="back", body_weight_share=100)
        self.dip = Exercise.objects.create(name="Dip V", muscle_group="chest", body_weight_share=70)
        self.run = Exercise.objects.create(name="Run V", muscle_group="legs", category="cardio")
        BodyWeightEntry.objects.create(user=self.noah, date=date(2026, 12, 1), weight=183.4, weight_unit="lb")
        self.client.force_authenticate(self.noah)
        res = self.client.post("/api/workouts/", {
            "name": "Chest and Back Workout", "date": "2026-12-04T15:00:00Z", "total_volume": 0,
            "performed_exercises": [
                {"exercise_id": self.bench.id, "sets": 2, "reps_per_set": [10, 8],
                 "weights_per_set": [60, 60], "weight_unit": "kg", "superset_group": 1},
                {"exercise_id": self.pullup.id, "sets": 2, "reps_per_set": [10, 10],
                 "weights_per_set": [0, 25], "weight_unit": "lb", "superset_group": 1},
                {"exercise_id": self.run.id, "sets": 0, "reps_per_set": [], "weights_per_set": [],
                 "duration_sec": 1800, "distance": "5.00", "distance_unit": "km"},
            ],
        }, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.workout = Workout.objects.get(id=res.data["id"])
        self.url = f"/api/feed/workouts/{self.workout.id}/"
        self.client.force_authenticate(self.me)

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_stranger_gets_404_not_403(self):
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.client.force_authenticate(self.stranger)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_friend_gets_the_workout(self):
        self.Friends.make_friends(self.me, self.noah)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200, res.data)
        data = res.data
        self.assertEqual(data["workout_id"], self.workout.id)
        self.assertEqual(data["user"], {"id": self.noah.id, "username": "noah"})
        self.assertFalse(data["is_own"])
        self.assertEqual(data["name"], "Chest and Back Workout")
        self.assertEqual(data["total_volume"], 2631)  # 18 × 60 kg + 10 × 25 lb: none of the 180 lb body weight
        pes = data["performed_exercises"]
        self.assertEqual([pe["exercise"]["name"] for pe in pes], ["Bench Press", "Pull Up V", "Run V"])
        bench, pullup, run = pes
        self.assertEqual((bench["reps_per_set"], bench["weights_per_set"], bench["weight_unit"]), ([10, 8], [60, 60], "kg"))
        self.assertEqual(bench["superset_group"], pullup["superset_group"])
        self.assertIsNotNone(bench["superset_group"])
        self.assertFalse(bench["uses_body_weight"])
        self.assertEqual(pullup["exercise"]["body_weight_share"], 100)
        self.assertTrue(pullup["uses_body_weight"])
        self.assertEqual(pullup["weights_per_set"], [0, 25])
        self.assertEqual((run["duration_sec"], run["distance_unit"]), (1800, "km"))
        self.assertEqual(float(run["distance"]), 5.0)

    def test_owner_gets_own_workout(self):
        self.client.force_authenticate(self.noah)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.data["is_own"])

    def test_no_body_weight_used_in_payload(self):
        self.Friends.make_friends(self.me, self.noah)
        body = self.client.get(self.url).content.decode()
        self.assertNotIn("body_weight_used", body)
        self.assertNotIn("183.4", body)
        for pe in self.client.get(self.url).data["performed_exercises"]:
            self.assertEqual(set(pe["exercise"]), {"id", "name", "muscle_group", "category", "body_weight_share"})

    def test_bodyweight_row_without_snapshot_still_reads_as_bodyweight(self):
        self.Friends.make_friends(self.me, self.noah)
        pe = self.workout.performed_exercises.get(exercise=self.pullup)
        pe.body_weight_used = None
        pe.body_weight_used_unit = None
        pe.save()
        data = self.client.get(self.url).data
        row = next(r for r in data["performed_exercises"] if r["exercise"]["id"] == self.pullup.id)
        self.assertTrue(row["uses_body_weight"])  # a friend without a weigh-in still reads "10 × BW"
        body = self.client.get(self.url).content.decode()
        self.assertNotIn("body_weight_used", body)
        self.assertNotIn("183.4", body)

    def test_unfriended_or_deleted_is_404(self):
        self.Friends.make_friends(self.me, self.noah)
        self.Friends.unfriend(self.noah, self.me.id)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.Friends.make_friends(self.me, self.noah)
        self.workout.delete()
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_owner_only_workout_endpoint_still_404_for_friend(self):
        self.Friends.make_friends(self.me, self.noah)
        self.assertEqual(self.client.get(f"/api/workouts/{self.workout.id}/").status_code, 404)


class FeedPRBadgeAPITests(APITestCase):
    """PR badges on Feed Items and the read-only workout (social-feed 04): the records endpoint's PRs for that
    workout, derived on read; a friend's bodyweight e1rm PR has no value (body weight privacy)."""

    def setUp(self):
        from datetime import datetime, timezone as tz
        from .services.friendship_service import FriendshipService
        self.dt = lambda day: datetime(2026, 11, day, 12, tzinfo=tz.utc)
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.pullup = Exercise.objects.create(name="Pull Up P", muscle_group="back", body_weight_share=100)
        self.run = Exercise.objects.create(name="Run P", muscle_group="legs", category="cardio")
        FriendshipService.make_friends(self.me, self.noah)
        # noah: day 1 baseline (never a PR), day 2 PRs on everything, day 3 added + e1rm PRs only
        self.w1 = self.workout(self.noah, 1, bench=(5, 100), pullup=(10, 0), run=(1800, "5.00"))
        self.w2 = self.workout(self.noah, 2, bench=(5, 110), pullup=(12, 25), run=(2100, "6.00"))
        self.w3 = self.workout(self.noah, 3, bench=(5, 110), pullup=(12, 30))
        self.client.force_authenticate(self.me)

    def workout(self, user, day, bench=None, pullup=None, run=None):
        w = Workout.objects.create(user=user, date=self.dt(day), name="W")
        if bench:
            reps, weight = bench
            PerformedExercise.objects.create(workout=w, exercise=self.bench, sets=1, reps_per_set=[reps],
                                             weights_per_set=[weight], weight_unit="lb")
        if pullup:
            reps, added = pullup
            PerformedExercise.objects.create(workout=w, exercise=self.pullup, sets=1, reps_per_set=[reps],
                                             weights_per_set=[added], weight_unit="lb",
                                             body_weight_used=180, body_weight_used_unit="lb")
        if run:
            sec, km = run
            PerformedExercise.objects.create(workout=w, exercise=self.run, sets=0, reps_per_set=[],
                                             weights_per_set=[], duration_sec=sec, distance=km, distance_unit="km")
        return w

    def feed_prs(self):
        data = self.client.get("/api/feed/").data
        return {item["workout_id"]: item["prs"] for item in data["results"]}

    def records_prs(self, workout):
        """The records endpoint's PRs of `workout` as its owner sees them, in the badge shape."""
        self.client.force_authenticate(workout.user)
        out = []
        for ex in (self.bench, self.pullup, self.run):
            for p in self.client.get(f"/api/exercises/{ex.id}/records/").json()["prs"]:
                if p["workout_id"] == workout.id:
                    out.append({"exercise_id": ex.id, "exercise_name": ex.name, "kind": p["kind"],
                                "value": p["value"], "unit": p["unit"]})
        self.client.force_authenticate(self.me)
        return out

    def key(self, prs):
        return sorted((p["exercise_id"], p["kind"], p["value"], p["unit"]) for p in prs)

    def test_feed_prs_match_records_for_owner(self):
        expected = {w.id: self.records_prs(w) for w in (self.w1, self.w2, self.w3)}
        self.client.force_authenticate(self.noah)
        got = self.feed_prs()
        for w in (self.w1, self.w2, self.w3):
            self.assertEqual(self.key(got[w.id]), self.key(expected[w.id]), w.id)
        self.assertEqual(
            {(p["exercise_id"], p["kind"]) for p in got[self.w2.id]},
            {(self.bench.id, "heaviest"), (self.bench.id, "e1rm"), (self.pullup.id, "reps"),
             (self.pullup.id, "e1rm"), (self.run.id, "distance"), (self.run.id, "pace")},
        )
        self.assertEqual({(p["exercise_id"], p["kind"]) for p in got[self.w3.id]},
                         {(self.pullup.id, "added"), (self.pullup.id, "e1rm")})
        self.assertTrue(all(p["value"] is not None for ps in got.values() for p in ps))

    def test_first_workout_never_a_pr(self):
        self.assertEqual(self.feed_prs()[self.w1.id], [])

    def test_friend_sees_bodyweight_e1rm_without_value_only(self):
        got = self.feed_prs()
        expected = {w.id: self.records_prs(w) for w in (self.w2, self.w3)}
        for wid, prs in expected.items():
            for p in prs:
                if p["exercise_id"] == self.pullup.id and p["kind"] == "e1rm":
                    p["value"] = None
            self.assertEqual(self.key(got[wid]), self.key(prs))
        bench_e1rm = next(p for p in got[self.w2.id] if p["kind"] == "e1rm" and p["exercise_id"] == self.bench.id)
        self.assertIsNotNone(bench_e1rm["value"])
        added = next(p for p in got[self.w3.id] if p["kind"] == "added")
        self.assertEqual((added["value"], added["unit"]), (30.0, "lb"))
        body = self.client.get("/api/feed/").content.decode()
        self.assertNotIn("previous_best", body)
        self.assertNotIn("body_weight_used", body)

    def test_prs_use_each_owners_own_history(self):
        # my heavier bench (earlier) doesn't stop noah's PR, and noah's history doesn't make mine one
        mine = self.workout(self.me, 4, bench=(5, 300))
        got = self.feed_prs()
        self.assertIn((self.bench.id, "heaviest"), {(p["exercise_id"], p["kind"]) for p in got[self.w2.id]})
        self.assertEqual(got[mine.id], [])

    def test_prs_in_workout_order_with_name(self):
        prs = self.feed_prs()[self.w2.id]
        self.assertEqual([p["exercise_id"] for p in prs][:2], [self.bench.id, self.bench.id])
        self.assertEqual(prs[0]["exercise_name"], "Bench Press")
        self.assertEqual(set(prs[0]), {"exercise_id", "exercise_name", "is_custom", "kind", "value", "unit",
                                       "performed_exercise_id", "set_index"})

    def test_pr_disappears_when_earlier_workout_is_deleted_and_baseline_moves(self):
        self.w1.delete()
        self.assertEqual(self.feed_prs()[self.w2.id], [])

    def test_feed_query_count_does_not_grow_with_items(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        with CaptureQueriesContext(connection) as small:
            self.client.get("/api/feed/")
        for day in range(4, 12):
            self.workout(self.noah, day, bench=(5, 100 + day), pullup=(10, day), run=(1800, "5.00"))
            self.workout(self.me, day, bench=(5, 100 + day))
        with CaptureQueriesContext(connection) as big:
            self.client.get("/api/feed/")
        self.assertEqual(len(big), len(small))

    def test_workout_view_carries_prs_with_same_redaction(self):
        res = self.client.get(f"/api/feed/workouts/{self.w2.id}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.key(res.data["prs"]), self.key(self.feed_prs()[self.w2.id]))
        self.assertIsNone(next(p for p in res.data["prs"]
                               if p["exercise_id"] == self.pullup.id and p["kind"] == "e1rm")["value"])
        self.client.force_authenticate(self.noah)
        own = self.client.get(f"/api/feed/workouts/{self.w2.id}/").data["prs"]
        self.assertIsNotNone(next(p for p in own
                                  if p["exercise_id"] == self.pullup.id and p["kind"] == "e1rm")["value"])
        self.assertEqual(self.client.get(f"/api/feed/workouts/{self.w1.id}/").data["prs"], [])


class KudosAPITests(APITestCase):
    """Kudos (social-feed 05): friend's workout only, toggle, idempotent, visible only where the workout is."""

    def setUp(self):
        from datetime import datetime, timezone as tz
        from .services.friendship_service import FriendshipService
        self.Friends = FriendshipService
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.ana = User.objects.create_user(username="ana", password="pw")
        self.stranger = User.objects.create_user(username="stranger", password="pw")
        self.workout = Workout.objects.create(
            user=self.noah, date=datetime(2026, 12, 4, 12, tzinfo=tz.utc), name="W", total_volume=0)
        self.mine = Workout.objects.create(
            user=self.me, date=datetime(2026, 12, 3, 12, tzinfo=tz.utc), name="Mine", total_volume=0)
        self.Friends.make_friends(self.me, self.noah)
        self.url = f"/api/feed/workouts/{self.workout.id}/kudos/"
        self.client.force_authenticate(self.me)

    def feed_item(self, workout_id, user=None):
        if user:
            self.client.force_authenticate(user)
        res = self.client.get("/api/feed/")
        self.assertEqual(res.status_code, 200)
        return next(i for i in res.data["results"] if i["workout_id"] == workout_id)

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.put(self.url).status_code, 401)
        self.assertEqual(self.client.delete(self.url).status_code, 401)

    def test_give_and_take_back_idempotent(self):
        for _ in range(2):
            res = self.client.put(self.url)
            self.assertEqual(res.status_code, 200, res.data)
            self.assertEqual(res.data["kudos_count"], 1)
            self.assertTrue(res.data["kudoed_by_me"])
            self.assertEqual(res.data["kudos"], [{"id": self.me.id, "username": "lifter"}])
        item = self.feed_item(self.workout.id)
        self.assertEqual((item["kudos_count"], item["kudoed_by_me"]), (1, True))
        for _ in range(2):
            res = self.client.delete(self.url)
            self.assertEqual(res.status_code, 200, res.data)
            self.assertEqual((res.data["kudos_count"], res.data["kudoed_by_me"], res.data["kudos"]), (0, False, []))
        item = self.feed_item(self.workout.id)
        self.assertEqual((item["kudos_count"], item["kudoed_by_me"]), (0, False))

    def test_own_workout_is_400(self):
        url = f"/api/feed/workouts/{self.mine.id}/kudos/"
        res = self.client.put(url)
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["error"]["code"], "own_workout")
        self.assertEqual(self.client.delete(url).status_code, 400)
        self.assertEqual(self.mine.kudos.count(), 0)

    def test_stranger_and_missing_are_404(self):
        self.client.force_authenticate(self.stranger)
        self.assertEqual(self.client.put(self.url).status_code, 404)
        self.assertEqual(self.client.delete(self.url).status_code, 404)
        self.assertEqual(self.workout.kudos.count(), 0)
        self.client.force_authenticate(self.me)
        self.assertEqual(self.client.put("/api/feed/workouts/999999/kudos/").status_code, 404)

    def test_counts_and_who_gave_seen_by_everyone_who_sees_the_workout(self):
        self.Friends.make_friends(self.ana, self.noah)
        self.client.put(self.url)
        self.client.force_authenticate(self.ana)
        self.client.put(self.url)
        # the owner sees both givers and has no Kudos of their own
        item = self.feed_item(self.workout.id, self.noah)
        self.assertEqual((item["kudos_count"], item["kudoed_by_me"]), (2, False))
        data = self.client.get(f"/api/feed/workouts/{self.workout.id}/").data
        self.assertEqual(data["kudos"], [{"id": self.me.id, "username": "lifter"},
                                         {"id": self.ana.id, "username": "ana"}])
        self.assertEqual((data["kudos_count"], data["kudoed_by_me"]), (2, False))
        # another friend (not friends with ana) sees ana too, plus their own state
        self.client.force_authenticate(self.me)
        data = self.client.get(f"/api/feed/workouts/{self.workout.id}/").data
        self.assertEqual((data["kudos_count"], data["kudoed_by_me"]), (2, True))

    def test_unfriended_giver_no_longer_counts_and_stranger_sees_nothing(self):
        self.client.put(self.url)
        self.Friends.unfriend(self.me, self.noah.id)
        self.assertEqual(self.client.put(self.url).status_code, 404)
        item = self.feed_item(self.workout.id, self.noah)
        self.assertEqual(item["kudos_count"], 0)
        self.assertEqual(self.client.get(f"/api/feed/workouts/{self.workout.id}/").data["kudos"], [])
        # re-friending brings the kept Kudos back
        self.Friends.make_friends(self.me, self.noah)
        self.assertEqual(self.feed_item(self.workout.id)["kudos_count"], 1)

    def test_kudos_deleted_with_the_workout(self):
        from .models import Kudos
        self.client.put(self.url)
        self.workout.delete()
        self.assertEqual(Kudos.objects.count(), 0)

    def test_feed_items_without_kudos_and_is_own(self):
        item = self.feed_item(self.mine.id)
        self.assertEqual((item["kudos_count"], item["kudoed_by_me"], item["is_own"]), (0, False, True))
        self.assertFalse(self.feed_item(self.workout.id)["is_own"])


class ReactionAPITests(APITestCase):
    """Reactions (crew-feed 03): Kudos, Strong or Fire on a friend's workout, one per person per workout."""

    def setUp(self):
        from .services.friendship_service import FriendshipService
        self.Friends = FriendshipService
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.ana = User.objects.create_user(username="ana", password="pw")
        self.stranger = User.objects.create_user(username="stranger", password="pw")
        self.workout = Workout.objects.create(user=self.noah, name="W", total_volume=0)
        self.mine = Workout.objects.create(user=self.me, name="Mine", total_volume=0)
        self.Friends.make_friends(self.me, self.noah)
        self.Friends.make_friends(self.ana, self.noah)
        self.detail_url = f"/api/feed/workouts/{self.workout.id}/"
        self.url = f"{self.detail_url}kudos/"

    def react(self, user, kind=None, url=None):
        self.client.force_authenticate(user)
        return self.client.put(url or self.url, {} if kind is None else {"kind": kind}, format="json")

    def feed_item(self, user):
        self.client.force_authenticate(user)
        res = self.client.get("/api/feed/")
        return next(i for i in res.data["results"] if i["workout_id"] == self.workout.id)

    def detail(self, user):
        self.client.force_authenticate(user)
        return self.client.get(self.detail_url)

    def test_another_kind_replaces_and_delete_takes_back(self):
        res = self.react(self.me, "fire")
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["reactions"], {"kudos": 0, "strong": 0, "fire": 1})
        self.assertEqual(res.data["my_reaction"], "fire")
        res = self.react(self.me, "strong")
        self.assertEqual(res.data["reactions"], {"kudos": 0, "strong": 1, "fire": 0})
        self.assertEqual(res.data["reacted_by"],
                         [{"user": {"id": self.me.id, "username": "lifter"}, "kind": "strong", "is_friend": False}])
        self.assertEqual(self.workout.kudos.count(), 1)
        res = self.client.delete(self.url)
        self.assertEqual((res.data["reactions"], res.data["my_reaction"], res.data["reacted_by"]),
                         ({"kudos": 0, "strong": 0, "fire": 0}, None, []))

    def test_without_a_kind_it_is_kudos_also_without_a_body(self):
        self.client.force_authenticate(self.me)
        self.assertEqual(self.client.put(self.url).data["my_reaction"], "kudos")
        self.assertEqual(self.react(self.ana).data["my_reaction"], "kudos")

    def test_unknown_kind_is_400_and_changes_nothing(self):
        self.react(self.me, "fire")
        for kind in ["heart", "", "FIRE", 1, ["fire"], {"a": 1}]:
            self.assertEqual(self.react(self.me, kind).status_code, 400, kind)
        self.assertEqual(self.client.put(self.url, ["fire"], format="json").status_code, 400)
        self.assertEqual(self.feed_item(self.me)["my_reaction"], "fire")

    def test_fields_of_the_previous_frontend_count_every_kind(self):
        self.react(self.ana)
        data = self.react(self.me, "fire").data
        self.assertEqual((data["kudos_count"], data["kudoed_by_me"]), (2, True))
        self.assertEqual(data["kudos"], [{"id": self.ana.id, "username": "ana"},
                                         {"id": self.me.id, "username": "lifter"}])
        item = self.feed_item(self.me)
        self.assertEqual((item["kudos_count"], item["kudoed_by_me"]), (2, True))

    def test_the_previous_release_can_still_insert(self):
        from django.db import connection
        from django.utils import timezone
        from .models import Kudos
        with connection.cursor() as cursor:
            cursor.execute(
                f"INSERT INTO {Kudos._meta.db_table} (user_id, workout_id, created_at) VALUES (%s, %s, %s)",
                [self.me.id, self.workout.id, timezone.now()])
        self.assertEqual(self.feed_item(self.me)["my_reaction"], "kudos")

    def test_feed_and_workout_agree_for_each_viewer(self):
        self.react(self.ana, "strong")
        self.react(self.me, "fire")
        for viewer, own in [(self.me, "fire"), (self.ana, "strong"), (self.noah, None)]:
            item, whole = self.feed_item(viewer), self.detail(viewer).data
            for data in (item, whole):
                self.assertEqual(data["reactions"], {"kudos": 0, "strong": 1, "fire": 1})
                self.assertEqual(data["my_reaction"], own)
            # the Feed leaves the viewer out; everyone is on the workout page
            self.assertEqual([r["user"]["username"] for r in item["reacted_by"]],
                             [u.username for u in (self.me, self.ana) if u != viewer])
            self.assertEqual(whole["reacted_by"], [
                {"user": {"id": self.ana.id, "username": "ana"}, "kind": "strong", "is_friend": viewer == self.noah},
                {"user": {"id": self.me.id, "username": "lifter"}, "kind": "fire", "is_friend": viewer == self.noah},
            ])

    def test_own_workout_is_400(self):
        res = self.react(self.me, "fire", url=f"/api/feed/workouts/{self.mine.id}/kudos/")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["error"]["code"], "own_workout")
        self.assertEqual(self.mine.kudos.count(), 0)

    def test_stranger_gets_404_and_no_names(self):
        self.react(self.me, "fire")
        res = self.react(self.stranger, "fire")
        self.assertEqual(res.status_code, 404)
        self.assertNotContains(res, "lifter", status_code=404)
        self.assertNotContains(self.detail(self.stranger), "lifter", status_code=404)
        self.assertEqual(self.client.delete(self.url).status_code, 404)
        self.assertNotContains(self.client.get("/api/feed/"), "lifter")
        self.assertEqual(self.workout.kudos.count(), 1)

    def test_after_an_unfriend_the_reaction_is_hidden_from_everyone(self):
        self.react(self.me, "fire")
        self.react(self.ana, "strong")
        self.Friends.unfriend(self.me, self.noah.id)
        self.assertEqual(self.react(self.me, "strong").status_code, 404)
        self.assertEqual(self.detail(self.me).status_code, 404)
        for viewer in (self.noah, self.ana):
            self.assertEqual(self.feed_item(viewer)["reactions"], {"kudos": 0, "strong": 1, "fire": 0})
            res = self.detail(viewer)
            self.assertEqual([r["user"]["username"] for r in res.data["reacted_by"]], ["ana"])
            self.assertNotContains(res, "lifter")
        # what someone else's reaction answers doesn't name them either
        self.assertNotContains(self.react(self.ana, "fire"), "lifter")

    def test_a_first_reaction_is_new_on_the_badge_changing_it_is_not(self):
        from datetime import timedelta
        from django.utils import timezone
        from .models import Kudos

        def new_kudos():
            self.client.force_authenticate(self.noah)
            return self.client.get("/api/social/badge/").data["new_kudos"]

        self.react(self.me, "fire")
        self.assertEqual(new_kudos(), 1)
        Kudos.objects.update(created_at=timezone.now() - timedelta(minutes=1))
        self.client.post("/api/social/seen/")
        self.react(self.me, "strong")
        self.assertEqual(new_kudos(), 0)
        self.react(self.ana, "strong")
        self.assertEqual(new_kudos(), 1)


class CommentAPITests(APITestCase):
    """Comments (crew-feed 04): written and read by whoever can see the workout, while the writer is the owner or a friend."""

    def setUp(self):
        from .services.friendship_service import FriendshipService
        self.Friends = FriendshipService
        self.noah = User.objects.create_user(username="noah", password="pw")  # owns the workout
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.ana = User.objects.create_user(username="ana", password="pw")  # doesn't know lifter
        self.stranger = User.objects.create_user(username="stranger", password="pw")
        self.workout = Workout.objects.create(user=self.noah, name="W", total_volume=0)
        self.Friends.make_friends(self.me, self.noah)
        self.Friends.make_friends(self.ana, self.noah)
        self.url = self.url_of(self.workout)

    def url_of(self, workout):
        return f"/api/feed/workouts/{workout.id}/comments/"

    def post(self, user, text="Nice work", client_id=None, url=None):
        import json
        import uuid
        self.client.force_authenticate(user)
        body = json.dumps({"text": text, "client_id": str(client_id or uuid.uuid4())})
        return self.client.post(url or self.url, body, content_type="application/json")

    def comments(self, user):
        self.client.force_authenticate(user)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200, res.data)
        return res.data["comments"]

    def texts(self, user):
        return [c["text"] for c in self.comments(user)]

    def delete(self, user, comment_id, url=None):
        self.client.force_authenticate(user)
        return self.client.delete(f"{url or self.url}{comment_id}/")

    def feed_item(self, user):
        self.client.force_authenticate(user)
        res = self.client.get("/api/feed/")
        return next(i for i in res.data["results"] if i["workout_id"] == self.workout.id)

    def new_comments(self, user):
        self.client.force_authenticate(user)
        return self.client.get("/api/social/badge/").data["new_comments"]

    # privacy

    def test_requires_auth(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertEqual(self.client.post(self.url, {}).status_code, 401)
        self.assertEqual(self.client.delete(f"{self.url}1/").status_code, 401)

    def test_a_stranger_gets_the_same_404_as_for_a_missing_workout(self):
        mine = self.post(self.me).data["id"]
        missing = "/api/feed/workouts/999999/comments/"
        self.client.force_authenticate(self.stranger)
        for there, nowhere in [
            (self.client.get(self.url), self.client.get(missing)),
            (self.post(self.stranger), self.post(self.stranger, url=missing)),
            (self.delete(self.stranger, mine), self.delete(self.stranger, mine, url=missing)),
        ]:
            self.assertEqual((there.status_code, nowhere.status_code), (404, 404))
            self.assertEqual(there.data, nowhere.data)
        self.assertEqual(self.texts(self.noah), ["Nice work"])
        self.assertNotContains(self.client.get("/api/feed/"), "stranger")

    def test_friends_of_the_owner_who_dont_know_each_other_see_only_id_and_username(self):
        self.post(self.me, "First")
        self.post(self.ana, "Second")
        seen = self.comments(self.ana)
        self.assertEqual([c["text"] for c in seen], ["First", "Second"])  # oldest first
        self.assertEqual(set(seen[0]), {"id", "user", "text", "created_at", "can_delete", "is_friend", "parent_id",
                                        "reply_to", "like_count", "liked_by_me"})
        self.assertEqual(seen[0]["user"], {"id": self.me.id, "username": "lifter"})
        self.assertEqual([c["can_delete"] for c in seen], [False, True])

    def test_an_unfriended_writer_is_hidden_everywhere_and_back_after_friends_again(self):
        self.post(self.ana, "From ana")
        hidden = self.post(self.me, "From lifter").data["id"]
        self.Friends.unfriend(self.noah, self.me.id)
        for viewer in (self.noah, self.ana):
            self.assertEqual(self.texts(viewer), ["From ana"])
            item = self.feed_item(viewer)
            self.assertEqual((item["comment_count"], item["latest_comment"]["text"]), (1, "From ana"))
        self.assertEqual(self.new_comments(self.noah), 1)
        self.assertEqual(self.delete(self.noah, hidden).status_code, 404)
        self.Friends.make_friends(self.noah, self.me)
        self.assertEqual(self.texts(self.noah), ["From ana", "From lifter"])
        self.assertEqual(self.new_comments(self.noah), 2)

    def test_an_unfriended_reader_gets_404_also_for_their_own_comment(self):
        mine = self.post(self.me).data["id"]
        self.Friends.unfriend(self.me, self.noah.id)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.post(self.me).status_code, 404)
        self.assertEqual(self.delete(self.me, mine).status_code, 404)
        self.assertNotContains(self.client.get("/api/feed/"), "Nice work")

    def test_delete_your_own_or_any_on_your_own_workout(self):
        first, second, third = (self.post(u).data["id"] for u in (self.me, self.ana, self.noah))
        self.assertEqual(self.delete(self.me, second).status_code, 404)
        self.assertEqual(self.delete(self.me, third).status_code, 404)  # the owner's
        self.assertEqual(len(self.comments(self.me)), 3)
        self.assertEqual(self.delete(self.me, first).status_code, 204)
        self.assertEqual(self.delete(self.me, first).status_code, 404)
        self.assertEqual(self.delete(self.noah, second).status_code, 204)
        self.assertEqual([c["id"] for c in self.comments(self.me)], [third])

    def test_a_comment_is_only_found_under_its_own_workout(self):
        mine = Workout.objects.create(user=self.me, name="Mine", total_volume=0)
        on_noahs = self.post(self.ana).data["id"]
        self.assertEqual(self.delete(self.me, on_noahs, url=self.url_of(mine)).status_code, 404)
        self.assertEqual(len(self.comments(self.noah)), 1)

    def test_a_deleted_workout_takes_its_comments_along(self):
        from .models import WorkoutComment
        self.post(self.me)
        self.workout.delete()
        self.assertEqual(WorkoutComment.objects.count(), 0)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.post(self.me).status_code, 404)
        self.assertEqual(self.new_comments(self.noah), 0)

    # posting

    def test_the_owner_can_answer_on_their_own_workout(self):
        self.post(self.me)
        self.assertEqual(self.post(self.noah, "Thanks").status_code, 201)
        self.assertEqual(self.texts(self.me), ["Nice work", "Thanks"])

    def test_text_is_cleaned(self):
        for raw, clean in [
            ("  Nice \t\n", "Nice"),
            ("a\r\nb \n \n\n\n c", "a\nb\n\n c"),
            ("a\u2028b", "a\nb"),
            ("\u202eevil\u202c\u2066x\u2069\u200f\u200b\x07\x1b", "evilx"),
            ("<b>hi</b> &amp;", "<b>hi</b> &amp;"),  # plain text: shown as typed
            ("\U0001F468\u200d\U0001F469\u200d\U0001F467", "\U0001F468\u200d\U0001F469\u200d\U0001F467"),
        ]:
            res = self.post(self.me, raw)
            self.assertEqual((res.status_code, res.data.get("text")), (201, clean))

    def test_empty_or_invalid_is_400(self):
        import uuid
        for text in ["", "  \n ", "\u200b", "\u202e", "\u200d", "\ufe0f", None, ["a"], "\x00", "\ud800"]:
            self.assertEqual(self.post(self.me, text).status_code, 400, repr(text))
        for body in [{"text": "a"}, {"text": "a", "client_id": "x"}, {"client_id": str(uuid.uuid4())}, ["a"]]:
            self.assertEqual(self.client.post(self.url, body, format="json").status_code, 400, body)
        self.assertEqual(self.comments(self.me), [])

    def test_up_to_200_characters(self):
        for character in ("a", "\U0001F4AA"):
            self.assertEqual(self.post(self.me, f"  {character * 200}\n").status_code, 201)
            self.assertEqual(self.post(self.me, character * 201).status_code, 400)

    def test_sending_again_is_not_a_second_comment(self):
        import uuid
        client_id = uuid.uuid4()
        first = self.post(self.me, client_id=client_id)
        again = self.post(self.me, client_id=client_id)
        self.assertEqual((first.status_code, again.status_code), (201, 200))
        self.assertEqual(first.data, again.data)
        # unique per user: someone else's id says nothing
        self.assertEqual(self.post(self.ana, client_id=client_id).status_code, 201)
        own = Workout.objects.create(user=self.me, name="Mine", total_volume=0)
        self.assertEqual(self.post(self.me, client_id=client_id, url=self.url_of(own)).status_code, 409)
        self.assertEqual(len(self.comments(self.me)), 2)

    def test_ten_a_minute_per_user(self):
        import uuid
        from .models import WorkoutComment
        last = uuid.uuid4()
        own = Workout.objects.create(user=self.me, name="Mine", total_volume=0)
        for i in range(9):
            self.assertEqual(self.post(self.me, url=self.url_of(own) if i % 2 else None).status_code, 201)
        self.assertEqual(self.post(self.me, client_id=last).status_code, 201)
        res = self.post(self.me)
        self.assertEqual((res.status_code, res.data["error"]["code"]), (429, "too_many_comments"))
        self.assertEqual(self.post(self.me, client_id=last).status_code, 200)  # a retry isn't one more
        self.assertEqual(self.post(self.ana).status_code, 201)
        WorkoutComment.objects.update(created_at=timezone.now() - timedelta(seconds=61))
        self.assertEqual(self.post(self.me).status_code, 201)

    # Feed and badge

    def test_feed_item_has_the_count_and_the_latest(self):
        item = self.feed_item(self.me)
        self.assertEqual((item["comment_count"], item["latest_comment"]), (0, None))
        self.post(self.me, "First")
        self.post(self.ana, "Second")
        for viewer in (self.noah, self.me):
            item = self.feed_item(viewer)
            self.assertEqual(item["comment_count"], 2)
            self.assertEqual(set(item["latest_comment"]), {"user", "text", "created_at"})
            self.assertEqual(item["latest_comment"]["user"], {"id": self.ana.id, "username": "ana"})
            self.assertEqual(item["latest_comment"]["text"], "Second")

    def test_feed_and_list_take_no_query_per_comment_or_workout(self):
        self.post(self.me)
        self.client.force_authenticate(self.noah)
        counts = []
        for _ in range(2):
            for url in ("/api/feed/", self.url):
                with CaptureQueriesContext(connection) as queries:
                    self.client.get(url)
                counts.append(len(queries))
            for _ in range(3):
                other = Workout.objects.create(user=self.noah, name="W", total_volume=0)
                self.post(self.ana, url=self.url_of(other))
                self.post(self.ana)
            self.client.force_authenticate(self.noah)
        self.assertEqual(counts[:2], counts[2:])

    def test_badge_counts_others_comments_on_own_workouts_until_seen(self):
        from .models import WorkoutComment
        self.post(self.me)
        self.post(self.ana)
        self.post(self.noah, "Thanks")
        self.assertEqual(self.new_comments(self.noah), 2)
        self.assertEqual(self.new_comments(self.me), 0)  # no news of answers on a friend's workout
        WorkoutComment.objects.update(created_at=timezone.now() - timedelta(minutes=1))
        self.client.force_authenticate(self.noah)
        self.client.post("/api/social/seen/")
        self.assertEqual(self.new_comments(self.noah), 0)
        self.post(self.me, "One more")
        self.assertEqual(self.new_comments(self.noah), 1)


class SocialBadgeAPITests(APITestCase):
    """Friends tab badge (social-feed 07): incoming requests + Kudos received since the tab was last opened."""

    def setUp(self):
        from datetime import datetime, timezone as tz
        from .services.friendship_service import FriendshipService
        self.Friends = FriendshipService
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        self.ana = User.objects.create_user(username="ana", password="pw")
        self.zoe = User.objects.create_user(username="zoe", password="pw")
        self.mine = Workout.objects.create(
            user=self.me, date=datetime(2026, 12, 3, 12, tzinfo=tz.utc), name="Mine", total_volume=0)
        self.Friends.make_friends(self.me, self.noah)
        self.Friends.make_friends(self.me, self.ana)

    def badge(self, user=None):
        self.client.force_authenticate(user or self.me)
        res = self.client.get("/api/social/badge/")
        self.assertEqual(res.status_code, 200)
        return res.data

    def kudos_from(self, user, workout=None):
        self.client.force_authenticate(user)
        res = self.client.put(f"/api/feed/workouts/{(workout or self.mine).id}/kudos/")
        self.assertEqual(res.status_code, 200, res.data)

    def seen(self):
        self.client.force_authenticate(self.me)
        res = self.client.post("/api/social/seen/")
        self.assertEqual(res.status_code, 204)

    def test_requires_auth(self):
        self.assertEqual(self.client.get("/api/social/badge/").status_code, 401)
        self.assertEqual(self.client.post("/api/social/seen/").status_code, 401)

    def test_empty(self):
        self.assertEqual(self.badge(), {"incoming_requests": 0, "crew_invitations": 0, "new_kudos": 0, "new_comments": 0})

    def test_counts_incoming_requests_and_kudos_received(self):
        self.client.force_authenticate(self.zoe)
        self.client.post("/api/friend-requests/", {"username": "lifter"}, format="json")
        self.kudos_from(self.noah)
        self.kudos_from(self.ana)
        # outgoing requests and Kudos I gave don't count
        theirs = Workout.objects.create(user=self.noah, name="Theirs", total_volume=0)
        self.kudos_from(self.me, theirs)
        self.client.force_authenticate(self.me)
        User.objects.create_user(username="stranger2", password="pw")
        self.client.post("/api/friend-requests/", {"username": "stranger2"}, format="json")
        self.assertEqual(self.badge(), {"incoming_requests": 1, "crew_invitations": 0, "new_kudos": 2, "new_comments": 0})
        self.assertEqual(self.badge(self.noah), {"incoming_requests": 0, "crew_invitations": 0, "new_kudos": 1, "new_comments": 0})

    def test_seen_resets_kudos_only(self):
        from datetime import timedelta
        from django.utils import timezone
        from .models import FriendRequest, Kudos
        self.client.force_authenticate(self.zoe)
        self.client.post("/api/friend-requests/", {"username": "lifter"}, format="json")
        self.kudos_from(self.noah)
        Kudos.objects.update(created_at=timezone.now() - timedelta(minutes=1))
        self.seen()
        self.assertEqual(self.badge(), {"incoming_requests": 1, "crew_invitations": 0, "new_kudos": 0, "new_comments": 0})
        self.kudos_from(self.ana)
        self.assertEqual(self.badge(), {"incoming_requests": 1, "crew_invitations": 0, "new_kudos": 1, "new_comments": 0})
        # handling the request clears that part
        req = FriendRequest.objects.get(to_user=self.me)
        self.client.post(f"/api/friend-requests/{req.id}/decline/")
        self.assertEqual(self.badge(), {"incoming_requests": 0, "crew_invitations": 0, "new_kudos": 1, "new_comments": 0})

    def test_unfriended_givers_kudos_dont_count(self):
        self.kudos_from(self.noah)
        self.Friends.unfriend(self.me, self.noah.id)
        self.assertEqual(self.badge()["new_kudos"], 0)

    def test_seen_creates_profile_lazily(self):
        from .models import UserProfile
        self.assertFalse(UserProfile.objects.filter(user=self.me).exists())
        self.seen()
        self.assertIsNotNone(UserProfile.objects.get(user=self.me).social_seen_at)


class WorkoutDayAPITests(APITestCase):
    """The Workout Day (ADR 0005): stored on create, shown as is, and what weeks group by."""

    def setUp(self):
        self.user = User.objects.create_user(username='alex', password='password123')
        self.bench = Exercise.objects.create(name='WD Bench', muscle_group='chest')
        self.client.force_authenticate(self.user)

    def log(self, date, day=None, reps=10, weight=100, client=None, **extra):
        payload = {
            'date': date, 'name': 'Chest Workout',
            'performed_exercises': [{'exercise_id': self.bench.id, 'sets': 1, 'reps_per_set': [reps],
                                     'weights_per_set': [weight], 'weight_unit': 'lb'}],
            **extra,
        }
        if day is not None:
            payload['workout_day'] = day
        res = (client or self.client).post('/api/workouts/', payload, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        return res.json()

    def volume(self, start, end):
        res = self.client.get(f'/api/analytics/weekly-volume/?start_date={start}&end_date={end}')
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()['weekly_volumes']

    def sessions(self, start, end):
        res = self.client.get(f'/api/analytics/weekly-frequency/?start_date={start}&end_date={end}')
        self.assertEqual(res.status_code, 200, res.content)
        return [(w['week'], w['workoutCount']) for w in res.json()['weekly_frequency']]

    def test_create_keeps_the_day_the_client_sends(self):
        # 7:00 AM Dec 9 in Makassar is still Dec 8 in UTC and New York
        self.assertEqual(self.log('2026-12-08T23:00:00Z', '2026-12-09')['workout_day'], '2026-12-09')

    def test_create_without_a_day_falls_back_to_new_york(self):
        self.assertEqual(self.log('2026-12-09T03:00:00Z')['workout_day'], '2026-12-08')
        self.assertEqual(self.log('2026-07-09T04:30:00Z')['workout_day'], '2026-07-09')  # daylight time

    def test_create_refuses_a_day_no_time_zone_could_give(self):
        # 11:30 PM Dec 8 in UTC: somewhere on Earth it is Dec 8 or 9, so one day either side is the most
        for day, status in (('2026-12-07', 201), ('2026-12-08', 201), ('2026-12-09', 201),
                            ('2026-12-06', 400), ('2026-12-10', 400), ('2062-12-08', 400)):
            res = self.client.post('/api/workouts/', {'date': '2026-12-08T23:30:00Z', 'name': 'Push', 'workout_day': day},
                                   format='json')
            self.assertEqual(res.status_code, status, day)
            if status == 400:
                self.assertIn('workout_day', res.json()['error']['fields'])
        # the same moment sent with an offset is still compared by its UTC date
        res = self.client.post('/api/workouts/', {'date': '2026-12-09T07:30:00+08:00', 'workout_day': '2026-12-10'},
                               format='json')
        self.assertEqual(res.status_code, 400)
        # without a timestamp the workout is dated now
        self.assertEqual(self.client.post('/api/workouts/', {'workout_day': '2001-01-01'}, format='json').status_code, 400)

    def test_the_day_is_fixed_once_saved(self):
        url = f"/api/workouts/{self.log('2026-12-08T23:00:00Z', '2026-12-09')['id']}/"
        self.assertEqual(self.client.patch(url, {'workout_day': '2026-12-10'}, format='json').status_code, 400)
        res = self.client.patch(url, {'name': 'Push', 'workout_day': '2026-12-09'}, format='json')
        self.assertEqual((res.status_code, res.json()['workout_day']), (200, '2026-12-09'))

    def test_the_date_stays_within_a_day_of_the_fixed_day(self):
        url = f"/api/workouts/{self.log('2026-12-08T23:00:00Z', '2026-12-09')['id']}/"
        for date, status in (('2026-12-10T23:30:00Z', 200), ('2026-12-08T00:00:00Z', 200),
                             ('2026-12-11T00:00:00Z', 400), ('2026-12-07T23:59:00Z', 400),
                             ('2026-12-11T07:00:00+08:00', 200)):
            res = self.client.patch(url, {'date': date}, format='json')
            self.assertEqual(res.status_code, status, date)
            if status == 400:
                self.assertIn('date', res.json()['error']['fields'])
        self.assertEqual(self.client.get(url).json()['workout_day'], '2026-12-09')

    def test_every_payload_with_a_workout_date_has_its_day(self):
        self.log('2026-12-01T23:00:00Z', '2026-12-02')
        w = self.log('2026-12-08T23:00:00Z', '2026-12-09', weight=120)
        day = '2026-12-09'
        get = lambda url: self.client.get(url).json()
        self.assertEqual({x['id']: x['workout_day'] for x in get('/api/workouts/?summary=1')}[w['id']], day)
        self.assertEqual(get('/api/feed/')['results'][0]['workout_day'], day)
        self.assertEqual(get(f"/api/feed/workouts/{w['id']}/")['workout_day'], day)
        self.assertEqual(get(f'/api/exercises/{self.bench.id}/history/')[0]['workout_day'], day)
        records = get(f'/api/exercises/{self.bench.id}/records/')
        self.assertEqual(records['best_e1rm']['workout_day'], day)
        self.assertEqual({pr['workout_day'] for pr in records['prs']}, {day})
        self.assertEqual([s['workout_day'] for s in records['series']], ['2026-12-02', day])

    def test_body_weight_used_is_the_entry_on_the_workout_day(self):
        pullup = Exercise.objects.create(name='WD Pull-up', muscle_group='back', body_weight_share=100)
        for date, weight in (('2026-12-08', 180), ('2026-12-09', 182)):
            self.client.post('/api/body-weight/', {'date': date, 'weight': weight, 'weight_unit': 'lb'}, format='json')
        row = {'exercise_id': pullup.id, 'sets': 1, 'reps_per_set': [5], 'weights_per_set': [0], 'weight_unit': 'lb'}
        w = self.log('2026-12-08T23:00:00Z', '2026-12-09', performed_exercises=[row])
        self.assertEqual(w['performed_exercises'][0]['body_weight_used'], 182)

    def test_weeks_run_monday_to_sunday_by_workout_day(self):
        # Both timestamps are Sunday Dec 6 in UTC; the second was done on Monday Dec 7 in Makassar
        self.log('2026-12-06T12:00:00Z', '2026-12-06')
        self.log('2026-12-06T23:00:00Z', '2026-12-07', weight=50)
        self.assertEqual(self.sessions('2026-11-30', '2026-12-13'), [('2026-W49', 1), ('2026-W50', 1)])
        self.assertEqual([(w['week'], w['totalVolume']) for w in self.volume('2026-11-30', '2026-12-13')],
                         [('2026-W49', 1000), ('2026-W50', 500)])

    def test_empty_weeks_are_zero_up_to_the_last_week_of_the_range(self):
        self.log('2026-11-18T12:00:00Z', '2026-11-18')
        self.log('2026-12-02T12:00:00Z', '2026-12-02')
        # starts at the first workout ever, not at the range start; ends with the (empty) current week
        self.assertEqual(self.sessions('2026-06-16', '2026-12-16'),
                         [('2026-W47', 1), ('2026-W48', 0), ('2026-W49', 1), ('2026-W50', 0), ('2026-W51', 0)])
        self.assertEqual(self.volume('2026-06-16', '2026-12-16')[1],
                         {'week': '2026-W48', 'avgVolumePerWorkout': 0, 'totalVolume': 0, 'workoutCount': 0})

    def test_empty_weeks_at_the_range_start_count_after_the_first_workout(self):
        self.log('2026-06-01T12:00:00Z', '2026-06-01')
        self.assertEqual(self.sessions('2026-12-01', '2026-12-16'),
                         [('2026-W49', 0), ('2026-W50', 0), ('2026-W51', 0)])

    def test_the_first_and_last_week_of_the_range_are_whole(self):
        self.log('2026-11-30T12:00:00Z', '2026-11-30')  # Monday, range starts on the Wednesday
        self.log('2026-12-16T23:00:00Z', '2026-12-17')  # saved further east, then flew back a day
        self.assertEqual(self.sessions('2026-12-02', '2026-12-16'),
                         [('2026-W49', 1), ('2026-W50', 0), ('2026-W51', 1)])

    def test_weeks_across_the_year_boundary(self):
        self.log('2026-12-21T12:00:00Z', '2026-12-21')
        self.log('2027-01-03T12:00:00Z', '2027-01-03')  # Sunday of 2026-W53
        self.log('2027-01-04T12:00:00Z', '2027-01-04')
        self.assertEqual(self.sessions('2026-12-21', '2027-01-05'),
                         [('2026-W52', 1), ('2026-W53', 1), ('2027-W01', 1)])

    def test_no_workouts_means_no_weeks_and_others_workouts_never_count(self):
        from rest_framework.test import APIClient
        other = APIClient()
        other.force_authenticate(User.objects.create_user(username='sam', password='password123'))
        self.log('2026-12-02T12:00:00Z', '2026-12-02', client=other)
        self.assertEqual(self.sessions('2026-11-01', '2026-12-16'), [])
        self.assertEqual(self.volume('2026-11-01', '2026-12-16'), [])

    def test_range_takes_timestamps_and_refuses_anything_else(self):
        self.log('2026-12-02T12:00:00Z', '2026-12-02')
        self.assertEqual(self.sessions('2026-11-01T10:00:00.000Z', '2026-12-04T10:00:00.000Z'), [('2026-W49', 1)])
        for name in ('weekly-volume', 'weekly-frequency'):
            for bad in ('soon', '2026-13-40'):
                self.assertEqual(self.client.get(f'/api/analytics/{name}/?end_date={bad}').status_code, 400)

    def test_range_refuses_absurd_dates(self):
        self.log('2026-12-02T12:00:00Z', '2026-12-02')
        absurd = ('end_date=9999-12-31', 'end_date=0001-01-02', 'end_date=0001-01-01T00:00:00Z',
                  'start_date=0001-01-01T00:00:00Z', 'start_date=2024-01-01&end_date=9999-12-20')
        for name in ('weekly-volume', 'weekly-frequency'):
            for params in absurd:
                self.assertEqual(self.client.get(f'/api/analytics/{name}/?{params}').status_code, 400, params)
        # an early start only means "everything"
        self.assertEqual(self.sessions('1970-01-01', '2026-12-04'), [('2026-W49', 1)])


class ConsistencyDaysTests(APITestCase):
    def test_two_workouts_on_one_day_are_one_day(self):
        from datetime import date, datetime, timezone as dt_tz
        user = User.objects.create_user(username='days', password='password123')
        self.client.force_authenticate(user)
        for day in (8, 8, 10):
            Workout.objects.create(user=user, date=datetime(2026, 12, day, 17, tzinfo=dt_tz.utc), workout_day=date(2026, 12, day))
        res = self.client.get('/api/analytics/weekly-frequency/?start_date=2026-12-07&end_date=2026-12-13')
        self.assertEqual(res.json()['weekly_frequency'], [{'week': '2026-W50', 'workoutCount': 3, 'dayCount': 2, 'goal': None}])

    def test_each_week_has_the_goal_it_had(self):
        from datetime import date, datetime, timezone as dt_tz
        from .models import HabitGoal
        user = User.objects.create_user(username='goals', password='password123')
        self.client.force_authenticate(user)
        Workout.objects.create(user=user, date=datetime(2026, 11, 24, 17, tzinfo=dt_tz.utc), workout_day=date(2026, 11, 24))
        for monday, days in ((date(2026, 11, 30), 2), (date(2026, 12, 14), 4)):
            HabitGoal.objects.create(user=user, starts_on=monday, days_per_week=days)
        other = User.objects.create_user(username='goals2', password='password123')
        HabitGoal.objects.create(user=other, starts_on=date(2026, 11, 2), days_per_week=7)
        res = self.client.get('/api/analytics/weekly-frequency/?start_date=2026-11-23&end_date=2026-12-16')
        self.assertEqual([w['goal'] for w in res.json()['weekly_frequency']], [None, 2, 2, 4])


class WorkoutDayMigrationTests(TestCase):
    def test_backfill_uses_new_york_time(self):
        from datetime import date, datetime, timezone as dt_tz
        user = User.objects.create_user(username='old', password='password123')
        cases = [
            (datetime(2026, 12, 9, 4, 59, tzinfo=dt_tz.utc), date(2026, 12, 8)),
            (datetime(2026, 12, 9, 5, 0, tzinfo=dt_tz.utc), date(2026, 12, 9)),
            (datetime(2026, 7, 9, 4, 0, tzinfo=dt_tz.utc), date(2026, 7, 9)),
        ]
        ids = [Workout.objects.create(user=user, date=when, workout_day=date(2000, 1, 1)).id for when, _ in cases]
        import_module('workouts.migrations.0024_workout_day').backfill(django_apps, None)
        self.assertEqual([Workout.objects.get(id=i).workout_day for i in ids], [day for _, day in cases])


class StrengthGoalAPITests(APITestCase):
    """/api/strength-goals/: up to three private weight x reps goals with best set and progress."""
    url = "/api/strength-goals/"
    today = "2026-12-16"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.pullup = Exercise.objects.create(name="Pull Up X", muscle_group="back", body_weight_share=100)
        self.run = Exercise.objects.create(name="Running", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.user)

    def log(self, day, reps, weights, unit="lb", exercise=None, user=None, body_weight=None):
        from datetime import datetime, timezone as dt_tz
        workout = Workout.objects.create(
            user=user or self.user, date=datetime(2026, 12, day, 12, tzinfo=dt_tz.utc))
        PerformedExercise.objects.create(
            workout=workout, exercise=exercise or self.bench, sets=len(reps), reps_per_set=list(reps),
            weights_per_set=list(weights), weight_unit=unit, body_weight_used=body_weight,
            body_weight_used_unit="lb" if body_weight else None,
        )
        return workout

    def post(self, exercise=None, weight=225, reps=5, unit="lb", **extra):
        return self.client.post(self.url, {
            "exercise_id": (exercise or self.bench).id, "weight": weight, "weight_unit": unit, "reps": reps,
            "today": self.today, **extra,
        }, format="json")

    def create(self, *args, **kwargs):
        res = self.post(*args, **kwargs)
        self.assertEqual(res.status_code, 201, res.data)
        return res.json()

    def goals(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        return res.json()

    def assertRefused(self, res, code):
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()["error"]["code"], code)
        return res.json()["error"]["message"]

    def test_unauthenticated_is_401(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.assertEqual(self.post().status_code, 401)

    def test_bar_starts_empty_at_the_current_best_and_fills_with_gains(self):
        self.log(1, [5], [180])  # est. 1RM 210
        goal = self.create(weight=210, deadline="2027-03-01")  # est. 1RM 245
        self.assertEqual(goal["exercise"], {
            "id": self.bench.id, "name": "Bench Press", "muscle_group": "chest", "category": "strength",
            "body_weight_share": None})
        self.assertEqual((goal["weight"], goal["weight_unit"], goal["reps"], goal["deadline"]),
                         (210.0, "lb", 5, "2027-03-01"))
        self.assertEqual((goal["start_e1rm"], goal["target_e1rm"], goal["progress"]), (210, 245, 0))
        self.assertEqual((goal["best"]["set"]["weight"], goal["best"]["set"]["reps"]), (180, 5))
        self.log(2, [5], [195])  # 227.5: halfway
        goal = self.goals()[0]
        self.assertEqual((goal["start_e1rm"], goal["progress"]), (210, 50))
        self.assertEqual(goal["best"]["value"], 227.5)

    def test_progress_is_clamped(self):
        best = self.log(1, [5], [180])
        self.create(weight=210)
        best.delete()
        self.log(2, [5], [100])
        self.assertEqual(self.goals()[0]["progress"], 0)
        self.log(3, [1], [300])
        self.assertEqual(self.goals()[0]["progress"], 100)

    def test_estimate_already_above_the_target_keeps_the_bar_empty(self):
        self.log(1, [12], [185])  # est. 1RM 259, yet 205 was never lifted
        self.assertEqual(self.create(weight=205)["progress"], 0)

    def test_never_done_exercise_has_no_best_then_starts_at_its_first_workout(self):
        goal = self.create()
        self.assertIsNone(goal["best"])
        self.assertIsNone(goal["start_e1rm"])
        self.assertEqual(goal["progress"], 0)
        self.log(17, [5], [195])  # 227.5, target 262.5
        self.assertEqual(self.goals()[0]["progress"], 0)
        self.log(18, [5], [210])  # 245
        goal = self.goals()[0]
        self.assertEqual((goal["start_e1rm"], goal["progress"]), (227.5, 50))

    def test_kg_goal_against_lb_sets(self):
        self.log(1, [1], [220])
        self.assertRefused(self.post(weight=99, unit="kg", reps=1), "already_lifted")  # 220 lb = 99.79 kg
        goal = self.create(weight=100, unit="kg", reps=1)
        self.assertEqual((goal["weight"], goal["weight_unit"], goal["target_e1rm"]), (100.0, "kg", 220.46))

    def test_already_lifted_needs_both_the_weight_and_the_reps(self):
        self.log(1, [3, 8], [225, 200])
        message = self.assertRefused(self.post(weight=200, reps=8), "already_lifted")
        self.assertEqual(message, "You've already lifted this. Pick a heavier weight or more reps.")
        self.create(weight=225, reps=5)

    def test_fourth_goal_is_refused(self):
        for weight in (200, 210, 220):
            self.create(weight=weight)
        message = self.assertRefused(self.post(weight=230), "goal_limit")
        self.assertEqual(message, "You can have up to three strength goals. Remove one to add another.")
        self.assertEqual(len(self.goals()), 3)
        self.client.force_authenticate(self.other)  # the limit is per user
        self.create()

    def test_invalid_goals(self):
        for field, kwargs in (
            ("reps", {"reps": 0}), ("reps", {"reps": 13}), ("weight", {"weight": 0}), ("weight", {"weight": -5}),
            ("weight_unit", {"unit": "stone"}), ("exercise_id", {"exercise": self.run}),
            ("deadline", {"deadline": "2026-12-15"}), ("today", {"today": None}),
        ):
            with self.subTest(field=field, **kwargs):
                res = self.post(**kwargs)
                self.assertEqual(res.status_code, 400)
                self.assertIn(field, res.json()["error"]["fields"])
        self.create(deadline=self.today)

    def test_bodyweight_goal_is_added_weight_on_body_weight(self):
        from .models import BodyWeightEntry
        BodyWeightEntry.objects.create(user=self.user, date="2026-12-01", weight=180, weight_unit="lb")
        BodyWeightEntry.objects.create(user=self.user, date="2026-12-17", weight=300, weight_unit="lb")  # after today
        self.log(1, [5], [0], exercise=self.pullup, body_weight=180)  # 210
        goal = self.create(self.pullup, weight=30)  # 210 x 5 -> 245
        self.assertEqual((goal["start_e1rm"], goal["target_e1rm"], goal["progress"]), (210, 245, 0))
        self.assertEqual(goal["best"]["set"]["body_weight_used"], 180)
        self.log(2, [5], [15], exercise=self.pullup, body_weight=180)
        self.assertEqual(self.goals()[0]["progress"], 50)

    def test_bodyweight_goal_at_zero_added_weight(self):
        self.log(1, [8], [0], exercise=self.pullup)
        self.assertRefused(self.post(self.pullup, weight=0, reps=8), "already_lifted")
        goal = self.create(self.pullup, weight=0, reps=10)
        self.assertEqual((goal["weight"], goal["progress"], goal["best"]), (0, 0, None))

    def test_bodyweight_goal_without_body_weight_measures_added_weight_only(self):
        self.log(1, [5], [30], exercise=self.pullup)  # 35
        self.assertRefused(self.post(self.pullup, weight=30), "already_lifted")
        self.assertEqual(self.create(self.pullup, weight=60)["target_e1rm"], 70)
        self.log(2, [5], [45], exercise=self.pullup, body_weight=180)  # weighed in since: 52.5 of added weight
        self.assertEqual(self.goals()[0]["progress"], 50)

    def test_edit_keeps_the_start_and_the_exercise(self):
        self.log(1, [5], [180])
        goal = self.create(weight=210, deadline="2027-03-01")
        self.log(2, [5], [195])
        res = self.client.patch(f"{self.url}{goal['id']}/", {
            "exercise_id": self.pullup.id, "weight": 240, "weight_unit": "lb", "reps": 5, "deadline": None,
            "today": self.today}, format="json")
        self.assertEqual(res.status_code, 200, res.data)
        data = res.json()
        self.assertEqual((data["weight"], data["deadline"], data["start_e1rm"], data["progress"]),
                         (240, None, 210, 25))
        self.assertEqual(data["exercise"]["id"], self.bench.id)
        self.assertEqual(self.client.get(f"{self.url}{goal['id']}/", {"today": self.today}).json(), data)

    def test_edit_to_a_lifted_set_is_refused_but_an_unchanged_target_is_not(self):
        goal = self.create(weight=200)
        self.log(17, [5], [210])
        url = f"{self.url}{goal['id']}/"
        self.assertRefused(self.client.patch(url, {"weight": 205, "today": self.today}, format="json"),
                           "already_lifted")
        res = self.client.patch(url, {"weight": 200, "reps": 5, "deadline": "2027-01-01", "today": self.today},
                                format="json")
        self.assertEqual(res.status_code, 200, res.data)

    def test_edit_after_the_deadline_passed_keeps_it(self):
        goal = self.create(deadline="2026-12-20")
        res = self.client.patch(f"{self.url}{goal['id']}/",
                                {"weight": 230, "deadline": "2026-12-20", "today": "2027-01-05"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)

    def test_remove(self):
        goal = self.create()
        self.assertEqual(self.client.delete(f"{self.url}{goal['id']}/").status_code, 204)
        self.assertEqual(self.goals(), [])

    def test_private_to_the_user(self):
        goal = self.create()
        custom = Exercise.objects.create(name="Mine", muscle_group="chest", owner=self.other, is_custom=True)
        self.assertEqual(self.post(custom).status_code, 400)
        self.log(1, [5], [500], user=self.other)
        self.assertIsNone(self.goals()[0]["best"])
        self.client.force_authenticate(self.other)
        self.assertEqual(self.goals(), [])
        url = f"{self.url}{goal['id']}/"
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.patch(url, {"weight": 1, "today": self.today}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)

    def best(self, exercise=None, **params):
        return self.client.get(f"{self.url}best/", {
            "exercise_id": (exercise or self.bench).id, "today": self.today, **params})

    def test_best_for_a_new_goal_is_the_one_the_goal_then_shows(self):
        from .models import BodyWeightEntry
        self.assertEqual(self.best().json(), {"best": None, "lifted": None})
        self.log(1, [5], [180])
        self.log(1, [5], [200], exercise=self.pullup)  # no Body Weight Used: 200 may be the whole load
        self.log(2, [5], [30], exercise=self.pullup, body_weight=150)
        BodyWeightEntry.objects.create(user=self.user, date="2026-12-10", weight=180, weight_unit="lb")
        for exercise, weight, today in (
            (self.bench, 180, self.today),
            (self.pullup, 30, self.today),
            (self.pullup, 200, "2026-12-09"),  # before the first Body Weight Entry: added weight only
        ):
            with self.subTest(exercise=exercise.name, today=today):
                res = self.best(exercise, today=today)
                self.assertEqual(res.status_code, 200, res.data)
                best = res.json()["best"]
                self.assertEqual(best["set"]["weight"], weight)
                self.assertEqual(self.create(exercise, weight=300, today=today)["best"], best)

    def test_best_ignores_sets_without_body_weight_once_there_is_an_entry(self):
        from .models import BodyWeightEntry
        self.log(1, [5], [45], exercise=self.pullup)
        BodyWeightEntry.objects.create(user=self.user, date="2026-12-10", weight=180, weight_unit="lb")
        self.assertIsNone(self.best(self.pullup).json()["best"])
        self.assertIsNone(self.create(self.pullup, weight=25)["best"])

    def lifted(self, exercise):
        return self.best(exercise).json()["lifted"]

    def test_lifted_lets_the_form_suggest_a_target_that_is_accepted(self):
        self.assertIsNone(self.lifted(self.pullup))
        self.log(1, [8], [0], exercise=self.pullup)  # no body weight and nothing added: no best
        self.assertEqual(self.lifted(self.pullup), {"weight": 0, "weight_unit": "lb", "reps": 5})
        self.assertRefused(self.post(self.pullup, weight=0), "already_lifted")
        self.create(self.pullup, weight=5)
        self.log(2, [15], [95])  # too many reps for an estimate: no best either
        self.assertEqual(self.lifted(self.bench), {"weight": 95, "weight_unit": "lb", "reps": 5})

    def test_lifted_is_the_heaviest_at_the_bests_reps(self):
        from .models import BodyWeightEntry
        self.log(1, [5], [30], exercise=self.pullup, body_weight=180)
        self.log(2, [5], [20], exercise=self.pullup, body_weight=200)  # the best, with less added weight
        BodyWeightEntry.objects.create(user=self.user, date="2026-12-03", weight=200, weight_unit="lb")
        self.assertEqual(self.lifted(self.pullup), {"weight": 30, "weight_unit": "lb", "reps": 5})

    def test_best_is_private_and_checks_its_input(self):
        custom = Exercise.objects.create(name="Mine", muscle_group="chest", owner=self.other, is_custom=True)
        self.log(1, [5], [500], user=self.other)
        self.assertEqual(self.best().json(), {"best": None, "lifted": None})
        for field, res in (
            ("exercise_id", self.best(custom)), ("exercise_id", self.best(self.run)),
            ("exercise_id", self.best(exercise_id="x")), ("today", self.best(today="")),
            ("today", self.client.get(f"{self.url}best/", {"exercise_id": self.bench.id})),
        ):
            self.assertEqual(res.status_code, 400)
            self.assertIn(field, res.json()["error"]["fields"])
        self.client.force_authenticate(None)
        self.assertEqual(self.best().status_code, 401)

    def test_target_is_compared_as_shown_in_either_weight_unit(self):
        self.log(1, [5], [61.2], unit="kg")  # 134.92 lb; a 135 lb goal shows as 61.2 kg
        self.assertRefused(self.post(weight=135), "already_lifted")
        self.create(weight=135.5)  # 61.5 kg
        self.log(2, [8], [135])
        self.assertRefused(self.post(weight=61.2, unit="kg", reps=8), "already_lifted")
        self.assertRefused(self.post(weight=61.25, unit="kg", reps=8), "already_lifted")  # shows as 135 lb
        self.create(weight=61.5, unit="kg", reps=8)

    def test_editing_a_goal_removed_meanwhile_does_not_bring_it_back(self):
        from unittest.mock import patch
        from .models import StrengthGoal
        from .views import StrengthGoalViewSet
        goal = self.create()
        get_object = StrengthGoalViewSet.get_object

        def removed_right_after(view):
            found = get_object(view)
            StrengthGoal.objects.filter(pk=found.pk).delete()
            return found

        with patch.object(StrengthGoalViewSet, "get_object", removed_right_after):
            res = self.client.patch(f"{self.url}{goal['id']}/", {"weight": 230, "today": self.today}, format="json")
        self.assertEqual(res.status_code, 404)
        self.assertEqual(self.goals(), [])

    def test_list_query_count_does_not_grow_with_goals(self):
        self.log(1, [5], [180])
        self.create()
        with self.assertNumQueries(2):
            self.goals()
        self.create(weight=230)
        self.create(self.pullup, weight=20)
        with self.assertNumQueries(2):
            self.goals()


class LiftTrendAPITests(APITestCase):
    """Lift Trend, projected month and the 12-week line on GET /api/strength-goals/."""
    today = date(2026, 12, 16)

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.client.force_authenticate(self.user)

    def log(self, *workouts, exercise=None, user=None):
        """(days ago, single lifted in lb) per workout: a single is its own Estimated 1RM."""
        for days_ago, weight in workouts:
            day = self.today - timedelta(days=days_ago)
            workout = Workout.objects.create(
                user=user or self.user, workout_day=day,
                date=datetime(day.year, day.month, day.day, 12, tzinfo=dt_timezone.utc))
            PerformedExercise.objects.create(
                workout=workout, exercise=exercise or self.bench, sets=1, reps_per_set=[1],
                weights_per_set=[weight], weight_unit="lb")

    def set_goal(self, weight=300, exercise=None, **extra):
        return StrengthGoal.objects.create(
            user=self.user, exercise=exercise or self.bench, weight=weight, weight_unit="lb", reps=1, **extra)

    def goals(self, today=None):
        res = self.client.get("/api/strength-goals/", {"today": str(today or self.today)})
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()

    def assertTrend(self, trend, *workouts):
        Workout.objects.all().delete()
        self.log(*workouts)
        self.assertEqual(self.goals()[0]["trend"], trend, workouts)

    def test_trend(self):
        self.set_goal()
        self.assertTrend("rising", (28, 200), (27, 201))  # one better workout is enough
        self.assertTrend("rising", (40, 200), (20, 150), (5, 205))
        self.assertTrend("stalled", (28, 200), (27, 200), (10, 195), (0, 191))
        self.assertTrend("stalled", (40, 200), (20, 200.04), (10, 190), (5, 190))  # reads the same: no rise
        self.assertTrend("falling", (40, 200), (10, 190), (5, 185))  # exactly 5% under
        self.assertTrend("rising", (200, 250), (40, 200), (10, 205), (5, 205))  # older than 12 weeks doesn't count

    def test_back_after_a_long_layoff(self):
        """Judged by the return itself: too early to tell for four weeks, then Rising with a month."""
        self.set_goal(260)
        self.log((400, 300))
        self.log(*((7 * n, 249 - 7 * n) for n in range(4)))
        self.assertEqual(self.goals()[0]["trend"], "unknown")
        self.log(*((7 * n, 249 - 7 * n) for n in range(4, 8)))
        goal = self.goals()[0]
        self.assertEqual(goal["trend"], "rising")
        self.assertIsNotNone(goal["projected_month"])

    def test_no_month_once_the_estimate_is_reached(self):
        self.set_goal(265)
        self.log((60, 240), (40, 250), (10, 266), (0, 230))
        self.assertEqual(self.goals()[0]["trend"], "rising")
        self.assertIsNone(self.goals()[0]["projected_month"])

    def test_unknown_when_trained_too_little(self):
        self.set_goal()
        self.assertTrend("unknown")
        self.assertTrend("unknown", (40, 200), (35, 210))  # nothing recent
        self.assertTrend("unknown", (20, 200), (10, 210), (5, 220))  # nothing to compare with
        self.assertTrend("unknown", (40, 200), (5, 120))  # one light day is not falling
        self.assertTrend("unknown", (40, 200), (10, 195), (5, 195))  # two without a rise or fall
        self.assertTrend("unknown", (40, 200), (-1, 250))  # dated after today

    def test_todays_date_moves_the_windows(self):
        self.set_goal()
        self.log((28, 200), (27, 210))
        self.assertEqual(self.goals()[0]["trend"], "rising")
        self.assertEqual(self.goals(self.today + timedelta(days=1))[0]["trend"], "unknown")
        res = self.client.get("/api/strength-goals/", {"today": "soon"})
        self.assertEqual(res.status_code, 400)

    def test_points_are_the_last_twelve_weeks(self):
        self.set_goal()
        self.log((84, 190), (83, 200), (0, 210))
        self.assertEqual(self.goals()[0]["points"], [
            {"workout_day": "2026-09-24", "value": 200.0}, {"workout_day": "2026-12-16", "value": 210.0}])

    def projected(self, weight):
        StrengthGoal.objects.all().delete()
        self.set_goal(weight)
        return self.goals()[0]["projected_month"]

    def test_projected_month(self):
        self.log((60, 200), (40, 210), (20, 220), (0, 230))  # half a pound a day
        self.assertEqual(self.projected(265), "2027-02")  # 70 days: Feb 24
        self.assertEqual(self.projected(412), "2027-12")  # 364 days
        self.assertIsNone(self.projected(413))  # over 12 months
        self.assertIsNone(self.projected(225))  # the fit is already past it

    def test_no_projected_month_without_its_conditions(self):
        for name, workouts in {
            "three workouts in 12 weeks": [(84, 190), (40, 210), (20, 220), (0, 230)],
            "not rising": [(60, 200), (40, 225), (20, 224), (10, 224)],
            "rising, but the fit goes down": [(60, 200), (27, 230), (5, 150), (3, 150)],
            "all on one day": [(0, 200), (0, 205), (0, 210), (0, 215)],
        }.items():
            with self.subTest(name):
                Workout.objects.all().delete()
                self.log(*workouts)
                self.assertIsNone(self.projected(265))

    def test_deadline_outlook_compares_days(self):
        self.log((60, 200), (40, 210), (20, 220), (0, 230))  # 265 in February
        for deadline, outlook in ((None, None), ("2027-03-01", "ahead"), ("2027-02-01", "behind"),
                                  ("2027-01-31", "behind"), ("2026-12-15", None)):  # that date is over
            StrengthGoal.objects.all().delete()
            self.set_goal(265, deadline=deadline)
            self.assertEqual(self.goals()[0]["deadline_outlook"], outlook, deadline)
        StrengthGoal.objects.all().delete()
        self.set_goal(500, deadline="2027-03-01")  # no projected month
        self.assertIsNone(self.goals()[0]["deadline_outlook"])

    def test_only_own_workouts_and_no_query_per_goal(self):
        self.log((40, 200), (5, 210), user=User.objects.create_user(username="other", password="pw"))
        self.set_goal()
        with CaptureQueriesContext(connection) as one:
            goal = self.goals()[0]
        self.assertEqual((goal["trend"], goal["points"]), ("unknown", []))
        for name in ("Squat", "Deadlift"):
            exercise = Exercise.objects.create(name=name, muscle_group="legs")
            self.set_goal(exercise=exercise)
            self.log((40, 200), (5, 210), exercise=exercise)
        with self.assertNumQueries(len(one)):
            self.assertEqual([g["trend"] for g in self.goals()], ["unknown", "rising", "rising"])


class HabitGoalTestCase(APITestCase):
    """Helpers for the Habit Goal tests. "Now" is Wednesday Dec 16, 2026."""
    url = '/api/habit-goal/'

    def setUp(self):
        self.user = User.objects.create_user(username='alex', password='password123')
        self.client.force_authenticate(self.user)
        self.now('2026-12-16')

    def now(self, day):
        """Move the server's clock to noon UTC of `day`, which is also the `today` sent by default."""
        from datetime import datetime
        from unittest import mock
        self.today = day
        patcher = mock.patch('django.utils.timezone.now', return_value=datetime.fromisoformat(f'{day}T12:00:00+00:00'))
        patcher.start()
        self.addCleanup(patcher.stop)

    def train(self, *days, client=None):
        for day in days:
            res = (client or self.client).post(
                '/api/workouts/', {'date': f'{day}T12:00:00Z', 'workout_day': day}, format='json')
            self.assertEqual(res.status_code, 201, res.content)

    def get(self, today=None):
        res = self.client.get(f'{self.url}?today={today or self.today}')
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()

    def set_goal(self, days):
        res = self.client.put(f'{self.url}?today={self.today}', {'days_per_week': days}, format='json')
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()

    def had_goal(self, days):
        """A goal kept since an earlier week."""
        from workouts.models import HabitGoal
        HabitGoal.objects.create(user=self.user, starts_on='2026-11-30', days_per_week=days)

    def remove_goal(self):
        res = self.client.delete(f'{self.url}?today={self.today}')
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()


class HabitGoalAPITests(HabitGoalTestCase):
    """The Habit Goal and where the current week stands against it."""

    def test_without_a_goal_or_workouts(self):
        self.assertEqual(self.get(), {
            'days_per_week': None, 'pending': None, 'suggested_days_per_week': None,
            'streak': None, 'break': None,
            'week': {'starts_on': '2026-12-14', 'workout_days': [], 'done': 0, 'status': None},
        })

    def test_first_goal_starts_this_week(self):
        self.train('2026-12-14')
        goal = self.set_goal(3)
        self.assertEqual((goal['days_per_week'], goal['pending']), (3, None))
        self.assertEqual(goal['week'], {'starts_on': '2026-12-14', 'workout_days': ['2026-12-14'], 'done': 1,
                                        'status': 'on_track'})
        self.assertEqual(self.get(), goal)
        # weeks before it had no goal
        self.assertIsNone(self.get('2026-12-13')['days_per_week'])

    def test_a_change_starts_next_monday_and_past_weeks_keep_their_goal(self):
        self.had_goal(3)
        goal = self.set_goal(5)
        self.assertEqual(goal['days_per_week'], 3)
        self.assertEqual(goal['pending'], {'days_per_week': 5, 'starts_on': '2026-12-21'})
        self.now('2026-12-21')
        goal = self.get()
        self.assertEqual((goal['days_per_week'], goal['pending']), (5, None))
        self.assertEqual(self.get('2026-12-20')['days_per_week'], 3)

    def test_the_very_first_goal_is_corrected_at_once_during_its_first_week(self):
        self.set_goal(7)
        self.now('2026-12-20')
        goal = self.set_goal(3)
        self.assertEqual((goal['days_per_week'], goal['pending']), (3, None))
        goal = self.remove_goal()
        self.assertEqual((goal['days_per_week'], goal['pending']), (None, None))
        self.set_goal(4)
        self.now('2026-12-21')
        goal = self.set_goal(5)
        self.assertEqual((goal['days_per_week'], goal['pending']), (4, {'days_per_week': 5, 'starts_on': '2026-12-28'}))

    def test_a_later_first_week_is_not_corrected_at_once(self):
        self.had_goal(3)
        self.remove_goal()
        self.now('2026-12-21')
        self.set_goal(4)
        goal = self.set_goal(2)
        self.assertEqual((goal['days_per_week'], goal['pending']), (4, {'days_per_week': 2, 'starts_on': '2026-12-28'}))

    def test_changing_again_replaces_the_pending_goal(self):
        self.had_goal(3)
        self.set_goal(5)
        self.assertEqual(self.set_goal(4)['pending'], {'days_per_week': 4, 'starts_on': '2026-12-21'})
        self.assertEqual(self.get('2026-12-28')['days_per_week'], 4)

    def test_setting_the_current_goal_again_drops_the_pending_one(self):
        self.had_goal(3)
        self.set_goal(5)
        goal = self.set_goal(3)
        self.assertEqual((goal['days_per_week'], goal['pending']), (3, None))
        self.assertEqual(self.get('2026-12-21')['days_per_week'], 3)

    def test_removing_the_goal_starts_next_monday(self):
        self.had_goal(3)
        self.set_goal(5)
        goal = self.remove_goal()
        self.assertEqual(goal['days_per_week'], 3)
        self.assertEqual(goal['pending'], {'days_per_week': None, 'starts_on': '2026-12-21'})
        self.now('2026-12-22')
        goal = self.get()
        self.assertEqual((goal['days_per_week'], goal['pending'], goal['week']['status']), (None, None, None))
        self.assertEqual(self.get('2026-12-20')['days_per_week'], 3)

        # nothing to keep for a week without a goal: a new one starts at once
        goal = self.set_goal(2)
        self.assertEqual((goal['days_per_week'], goal['pending']), (2, None))
        self.assertEqual(self.get('2026-12-20')['days_per_week'], 3)

    def test_removal_can_be_taken_back(self):
        self.had_goal(3)
        self.remove_goal()
        self.assertIsNone(self.set_goal(3)['pending'])

    def test_removing_without_a_goal_changes_nothing(self):
        self.assertEqual(self.remove_goal(), self.get())
        self.assertIsNone(self.get()['pending'])

    def test_flying_west_over_a_monday_after_the_first_goal(self):
        self.now('2026-12-21')
        self.set_goal(3)
        self.today = '2026-12-20'  # still Sunday where the user landed
        self.assertEqual(self.get()['pending'], {'days_per_week': 3, 'starts_on': '2026-12-21'})
        goal = self.set_goal(4)
        self.assertEqual((goal['days_per_week'], goal['pending']), (4, None))
        self.assertEqual(self.get('2026-12-21')['days_per_week'], 4)

    def test_two_workouts_on_one_day_count_once_and_weeks_end_on_sunday(self):
        self.train('2026-12-13', '2026-12-14', '2026-12-14', '2026-12-16', '2026-12-21')
        week = self.get()['week']
        self.assertEqual((week['workout_days'], week['done']), (['2026-12-14', '2026-12-16'], 2))

    def test_cardio_counts(self):
        run = Exercise.objects.create(name='HG Run', muscle_group='legs', category='cardio')
        res = self.client.post('/api/workouts/', {
            'date': '2026-12-15T12:00:00Z', 'workout_day': '2026-12-15',
            'performed_exercises': [{'exercise_id': run.id, 'duration_sec': 1800}],
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(self.get()['week']['workout_days'], ['2026-12-15'])

    def test_week_across_the_year_boundary(self):
        self.now('2027-01-01')
        self.train('2026-12-28', '2027-01-01')
        self.assertEqual(self.get()['week'], {
            'starts_on': '2026-12-28', 'workout_days': ['2026-12-28', '2027-01-01'], 'done': 2, 'status': None})

    def test_week_status(self):
        # goal 3, trained on Monday
        self.train('2026-12-14')
        self.set_goal(3)
        self.assertEqual(self.get('2026-12-14')['week']['status'], 'on_track')     # needs 2 of Tue-Sun
        self.assertEqual(self.get('2026-12-18')['week']['status'], 'on_track')     # needs 2 of Fri, Sat, Sun
        self.assertEqual(self.get('2026-12-19')['week']['status'], 'last_chance')  # needs both Sat and Sun
        self.assertEqual(self.get('2026-12-20')['week']['status'], 'missed')       # needs 2, only Sunday left
        self.train('2026-12-19')
        self.assertEqual(self.get('2026-12-19')['week']['status'], 'last_chance')  # trained today: Sunday needed
        self.assertEqual(self.get('2026-12-20')['week']['status'], 'last_chance')
        self.train('2026-12-20')
        self.assertEqual(self.get('2026-12-20')['week']['status'], 'done')

    def test_last_chance_needs_a_skipped_day(self):
        self.had_goal(7)
        self.assertEqual(self.get('2026-12-14')['week']['status'], 'on_track')
        self.train('2026-12-14')
        self.assertEqual(self.get('2026-12-14')['week']['status'], 'on_track')
        self.assertEqual(self.get('2026-12-15')['week']['status'], 'on_track')
        self.assertEqual(self.get('2026-12-16')['week']['status'], 'missed')
        self.set_goal(6)
        self.assertEqual(self.get('2026-12-22')['week']['status'], 'last_chance')  # Monday skipped

    def test_more_days_than_the_goal_is_still_done(self):
        self.train('2026-12-14', '2026-12-15', '2026-12-16')
        week = self.set_goal(2)['week']
        self.assertEqual((week['done'], week['status']), (3, 'done'))

    def test_suggestion_averages_the_last_eight_weeks_with_empty_ones(self):
        # The 8 whole weeks before this one start Oct 19.
        self.train('2026-09-07')  # older: only shows that all 8 weeks count
        self.train(*(f'2026-10-{d}' for d in (19, 20, 21, 22, 23, 24, 25, 26, 27, 28)))
        self.train(*(f'2026-11-{d:02d}' for d in (2, 3, 4, 5, 6, 7, 8, 9, 10)))
        self.assertEqual(self.get()['suggested_days_per_week'], 2)  # 19 / 8
        self.train('2026-12-13')
        self.assertEqual(self.get()['suggested_days_per_week'], 3)  # 20 / 8 = 2.5
        self.train('2026-12-14', '2026-12-15', '2026-12-16')  # the unfinished week doesn't count
        self.assertEqual(self.get()['suggested_days_per_week'], 3)

    def test_suggestion_starts_at_the_first_workout(self):
        self.train('2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-08', '2026-12-09')
        self.assertEqual(self.get()['suggested_days_per_week'], 3)  # 4 and 2

    def test_suggestion_is_at_least_one_and_needs_a_whole_week(self):
        self.train('2026-12-15')
        self.assertIsNone(self.get()['suggested_days_per_week'])
        self.train('2026-01-05')
        self.assertEqual(self.get()['suggested_days_per_week'], 1)

    def test_refuses_anything_but_one_to_seven_days(self):
        for bad in (0, 8, -1, 2.5, 'many', None, True):
            res = self.client.put(f'{self.url}?today={self.today}', {'days_per_week': bad}, format='json')
            self.assertEqual(res.status_code, 400, bad)
            self.assertIn('days_per_week', res.json()['error']['fields'])
        for body in ({}, [3]):
            self.assertEqual(self.client.put(self.url, body, format='json').status_code, 400)
        self.assertIsNone(self.get()['days_per_week'])
        self.assertEqual([self.set_goal(n)['days_per_week'] for n in (7, 1)], [7, 1])

    def test_refuses_an_absurd_today(self):
        for bad in ('soon', '0001-01-01', '9999-12-31'):
            res = self.client.get(f'{self.url}?today={bad}')
            self.assertEqual(res.status_code, 400, bad)
            self.assertIn('today', res.json()['error']['fields'])

    def test_a_goal_is_only_changed_as_of_now(self):
        # otherwise a wrong `today` could rejudge past weeks; one day either side is another time zone
        for day, status in (('2026-12-14', 400), ('2026-12-15', 200), ('2026-12-17', 200), ('2026-12-18', 400)):
            url = f'{self.url}?today={day}'
            self.assertEqual(self.client.put(url, {'days_per_week': 3}, format='json').status_code, status, day)
            self.assertEqual(self.client.delete(url).status_code, status, day)

    def test_private_to_the_user(self):
        from rest_framework.test import APIClient
        other = APIClient()
        other.force_authenticate(User.objects.create_user(username='sam', password='password123'))
        self.train('2026-12-01', '2026-12-14')
        self.had_goal(3)
        self.set_goal(5)
        theirs = other.get(f'{self.url}?today={self.today}').json()
        self.assertEqual((theirs['days_per_week'], theirs['pending'], theirs['suggested_days_per_week'],
                          theirs['week']['done']), (None, None, None, 0))
        other.put(f'{self.url}?today={self.today}', {'days_per_week': 1}, format='json')
        other.delete(f'{self.url}?today={self.today}')
        self.assertEqual((self.get()['days_per_week'], self.get()['pending']['days_per_week']), (3, 5))

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        for method in (self.client.get, self.client.put, self.client.delete):
            self.assertEqual(method(self.url).status_code, 401)


class StreakAPITests(HabitGoalTestCase):
    """The Streak on the Habit Goal endpoint."""

    def history(self, weeks):
        """
        A goal of 1 day a week and one letter per finished week, the last one being last week:
        x = met, . = missed, B = Break.
        """
        from datetime import date, timedelta
        from workouts.models import Break, HabitGoal
        today = date.fromisoformat(self.today)
        this_monday = today - timedelta(days=today.weekday())
        mondays = [this_monday - timedelta(weeks=n) for n in range(len(weeks), 0, -1)]
        HabitGoal.objects.create(user=self.user, starts_on=mondays[0], days_per_week=1)
        for monday, letter in zip(mondays, weeks):
            if letter == 'x':
                Workout.objects.create(user=self.user, workout_day=monday)
            elif letter == 'B':
                Break.objects.create(user=self.user, starts_on=monday, weeks=1)
        return mondays

    def test_the_week_a_goal_starts_again_is_never_a_miss(self):
        from datetime import date, timedelta
        from workouts.models import HabitGoal
        mondays = self.history('xxxx....')  # then: one miss, two weeks without a goal, set again late in last week
        HabitGoal.objects.create(user=self.user, starts_on=mondays[5], days_per_week=None)
        HabitGoal.objects.create(user=self.user, starts_on=mondays[7], days_per_week=1)
        self.assertEqual(mondays[7] + timedelta(weeks=1), date.fromisoformat(self.today) - timedelta(days=date.fromisoformat(self.today).weekday()))
        self.assertStreak(4, 4, 1, (4, 5))

    def assertStreak(self, current, longest, forgiven, recent, today=None):
        met, of = recent
        self.assertEqual(self.get(today)['streak'], {
            'current': current, 'longest': longest, 'forgiven': forgiven, 'recent': {'met': met, 'of': of}})

    def check(self, weeks, *expected):
        from workouts.models import Break, HabitGoal
        with self.subTest(weeks):
            for model in (Break, HabitGoal, Workout):
                model.objects.filter(user=self.user).delete()
            self.history(weeks)
            self.assertStreak(*expected)

    def test_a_new_goal_adds_its_week_once_met(self):
        self.set_goal(2)
        self.assertStreak(0, 0, 0, (0, 0))
        self.train('2026-12-14', '2026-12-16')
        self.assertStreak(1, 1, 0, (0, 0))

    def test_one_missed_week_in_four_is_forgiven(self):
        self.check('xxx', 3, 3, 0, (3, 3))
        self.check('xxx.', 3, 3, 1, (3, 4))
        self.check('xxx.x', 4, 4, 1, (4, 5))
        self.check('x.xxx.x', 5, 5, 2, (5, 7))

    def test_a_second_missed_week_in_four_ends_it(self):
        self.check('xx..', 0, 2, 0, (2, 4))
        self.check('x.xx.', 0, 3, 0, (3, 5))
        self.check('x.xx.x', 1, 3, 0, (4, 6))
        self.check('xxx..xx.', 0, 3, 0, (5, 8))

    def test_the_very_first_goal_week_is_never_a_miss(self):
        self.check('.', 0, 0, 0, (0, 0))
        self.check('.x', 1, 1, 0, (1, 1))
        self.check('.x.x', 2, 2, 1, (2, 3))
        # nothing to forgive before the first met week
        self.check('..xxx', 3, 3, 0, (3, 4))

    def test_break_weeks_are_skipped(self):
        self.check('xxBx', 3, 3, 0, (3, 3))
        self.check('x.xxBx.', 4, 4, 2, (4, 6))  # the three counted weeks before the last miss were met
        self.check('xx.Bx.', 0, 3, 0, (3, 5))   # a Break doesn't push an earlier miss out of the four

    def test_training_during_a_break_adds_nothing(self):
        mondays = self.history('xxBx')
        self.train(str(mondays[2]))
        self.assertStreak(3, 3, 0, (3, 3))

    def test_weeks_without_a_goal_are_skipped(self):
        from workouts.models import HabitGoal
        mondays = self.history('xx..x')
        HabitGoal.objects.create(user=self.user, starts_on=mondays[2], days_per_week=None)
        HabitGoal.objects.create(user=self.user, starts_on=mondays[4], days_per_week=1)
        self.assertStreak(3, 3, 0, (3, 3))

    def test_each_week_is_judged_by_the_goal_it_had(self):
        from workouts.models import HabitGoal
        mondays = self.history('xxxx')
        HabitGoal.objects.create(user=self.user, starts_on=mondays[2], days_per_week=2)
        self.assertStreak(0, 2, 0, (2, 4))

    def test_workouts_before_the_first_goal_never_count(self):
        self.train('2026-12-01', '2026-12-08')
        self.set_goal(1)
        self.assertStreak(0, 0, 0, (0, 0))

    def test_the_current_week_never_ends_a_streak(self):
        self.history('xx.')
        self.assertStreak(2, 2, 1, (2, 3), today='2026-12-20')
        # the week is over: a second miss in four
        self.assertStreak(0, 2, 0, (2, 4), today='2026-12-21')
        self.train('2026-12-20')
        self.assertStreak(3, 3, 1, (2, 3), today='2026-12-20')

    def test_recent_weeks_are_the_last_twelve(self):
        self.check('x..' + 'x' * 11, 11, 11, 0, (11, 12))
        self.check('xBx' + 'x' * 10, 12, 12, 0, (12, 12))

    def test_workouts_added_or_deleted_later_change_it(self):
        mondays = self.history('xx..')
        self.train(str(mondays[2]))
        self.assertStreak(3, 3, 1, (3, 4))
        Workout.objects.get(user=self.user, workout_day=mondays[2]).delete()
        self.assertStreak(0, 2, 0, (2, 4))

    def test_across_the_year_boundary(self):
        self.now('2027-01-12')
        self.history('xxxx')
        self.assertStreak(4, 4, 0, (4, 4))

    def test_queries_do_not_grow_with_the_history(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        counts = []
        for weeks in ('x', 'x.xBxx' * 20):
            self.user = User.objects.create_user(username=f'lifter{len(weeks)}', password='password123')
            self.client.force_authenticate(self.user)
            self.history(weeks)
            with CaptureQueriesContext(connection) as queries:
                self.get()
            counts.append(len(queries))
        self.assertEqual(counts[0], counts[1])


class BreakAPITests(HabitGoalTestCase):
    """Planning, changing and cancelling Breaks. The current week starts Monday Dec 14, 2026."""
    break_url = '/api/habit-goal/breaks/'

    def plan(self, starts_on, weeks, status=201):
        res = self.client.post(f'{self.break_url}?today={self.today}', {'starts_on': starts_on, 'weeks': weeks},
                               format='json')
        self.assertEqual(res.status_code, status, res.content)
        return res.json()

    def change(self, break_id, weeks, status=200):
        res = self.client.patch(f'{self.break_url}{break_id}/?today={self.today}', {'weeks': weeks}, format='json')
        self.assertEqual(res.status_code, status, res.content)
        return res.json()

    def cancel(self, break_id, status=200):
        res = self.client.delete(f'{self.break_url}{break_id}/?today={self.today}')
        self.assertEqual(res.status_code, status, res.content)
        return res.json()

    def test_plan_a_break(self):
        self.had_goal(3)
        body = self.plan('2026-12-21', 2)
        planned = body['break']
        self.assertEqual(planned, {
            'id': planned['id'], 'starts_on': '2026-12-21', 'ends_on': '2027-01-03', 'weeks': 2})
        self.assertEqual(body['week']['status'], 'on_track')
        self.assertEqual(self.get(), body)
        self.assertEqual(self.get('2026-12-21')['week']['status'], 'break')
        self.assertEqual(self.get('2027-01-03')['week']['status'], 'break')
        after = self.get('2027-01-04')
        self.assertEqual((after['week']['status'], after['break']), ('on_track', None))

    def test_a_break_can_start_this_week(self):
        self.had_goal(1)
        self.train('2026-12-14')
        body = self.plan('2026-12-14', 1)
        self.assertEqual((body['week']['status'], body['week']['done']), ('break', 1))
        self.assertEqual(body['streak']['current'], 0)

    def test_refuses_a_wrong_start_or_length(self):
        for starts_on in ('2026-12-07', '2026-12-22', '2027-12-20', '9999-12-27', 'soon', None):
            self.assertIn('starts_on', self.plan(starts_on, 1, status=400)['error']['fields'], starts_on)
        for weeks in (0, 5, -1, 1.5, 'two', None):
            self.assertIn('weeks', self.plan('2026-12-21', weeks, status=400)['error']['fields'], weeks)
        self.assertEqual(self.plan('2026-12-21', 5, status=400)['error']['fields'],
                         {'weeks': ['A Break can be 1 to 4 weeks long.']})
        self.assertIsNone(self.get()['break'])

    def test_breaks_may_not_overlap_or_touch(self):
        self.plan('2027-01-04', 2)  # to Jan 17
        for starts_on, weeks in (('2027-01-04', 2), ('2027-01-11', 1), ('2026-12-28', 4), ('2026-12-28', 1),
                                 ('2027-01-18', 1)):
            error = self.plan(starts_on, weeks, status=400)['error']
            self.assertEqual(error['fields'], {'starts_on': [
                'You have a Break from Jan 4 to Jan 17. Leave at least one week between Breaks.']}, starts_on)
        self.plan('2026-12-21', 1)
        self.plan('2027-01-25', 4)

    def test_the_running_break_comes_first_then_the_next(self):
        self.plan('2026-12-28', 1)
        self.plan('2026-12-14', 1)
        self.assertEqual(self.get()['break']['starts_on'], '2026-12-14')
        self.assertEqual(self.get('2026-12-21')['break']['starts_on'], '2026-12-28')

    def test_change_the_length(self):
        planned = self.plan('2026-12-21', 3)['break']
        self.assertEqual(self.change(planned['id'], 1)['break'], {**planned, 'weeks': 1, 'ends_on': '2026-12-27'})
        self.plan('2027-01-11', 1)
        self.assertEqual(self.change(planned['id'], 2)['break']['weeks'], 2)
        self.assertIn('weeks', self.change(planned['id'], 3, status=400)['error']['fields'])  # would touch the next
        self.assertIn('weeks', self.change(planned['id'], 5, status=400)['error']['fields'])
        self.assertEqual(self.get()['break']['weeks'], 2)

    def test_a_running_break_keeps_the_weeks_already_passed(self):
        self.had_goal(1)
        running = self.plan('2026-12-14', 4)['break']
        self.now('2026-12-30')
        self.assertEqual(self.change(running['id'], 1, status=400)['error']['fields'],
                         {'weeks': ['2 weeks of this Break have already passed.']})
        self.assertEqual(self.change(running['id'], 3)['break']['ends_on'], '2027-01-03')
        body = self.cancel(running['id'])
        self.assertEqual((body['break'], body['week']['status']), (None, 'on_track'))
        self.assertEqual(self.get('2026-12-27')['week']['status'], 'break')
        self.assertIn('fields', self.plan('2026-12-28', 1, status=400)['error'])  # would touch the weeks kept
        self.plan('2027-01-04', 1)

    def test_cancel_a_planned_break_or_one_in_its_first_week(self):
        for starts_on in ('2026-12-21', '2026-12-14'):
            planned = self.plan(starts_on, 2)['break']
            self.assertIsNone(self.cancel(planned['id'])['break'])
            self.assertIsNone(self.get(starts_on)['break'])
            self.cancel(planned['id'], status=404)

    def test_a_finished_break_stays(self):
        finished = self.plan('2026-12-14', 1)['break']
        self.now('2026-12-21')
        self.assertEqual(self.change(finished['id'], 2, status=400)['error']['message'], 'This Break is already over.')
        self.assertEqual(self.cancel(finished['id'], status=400)['error']['message'], 'This Break is already over.')
        self.assertEqual(self.get('2026-12-14')['break'], finished)

    def test_breaks_are_private(self):
        planned = self.plan('2026-12-21', 1)['break']
        self.client.force_authenticate(User.objects.create_user(username='sam', password='password123'))
        self.assertIsNone(self.get()['break'])
        self.change(planned['id'], 2, status=404)
        self.cancel(planned['id'], status=404)
        self.plan('2026-12-21', 1)
        self.client.force_authenticate(None)
        self.plan('2027-01-11', 1, status=401)
        self.change(planned['id'], 2, status=401)
        self.cancel(planned['id'], status=401)

    def test_changes_need_the_real_date(self):
        planned = self.plan('2026-12-21', 1)['break']
        self.today = '2026-12-01'
        for body in (self.plan('2026-12-07', 1, status=400), self.change(planned['id'], 2, status=400),
                     self.cancel(planned['id'], status=400)):
            self.assertIn('today', body['error']['fields'])


class MuscleBalanceAPITests(APITestCase):
    """/api/analytics/muscle-balance/: Weekly Sets of the six groups against the user's own usual."""
    url = '/api/analytics/muscle-balance/?today=2026-12-16'

    def setUp(self):
        self.user = User.objects.create_user(username='balance', password='password123')
        self.client.force_authenticate(self.user)
        self.exercises = {
            group: Exercise.objects.create(name=f'{group} only', muscle_group=group, is_custom=True, owner=self.user)
            for group in ('chest', 'back', 'shoulders', 'arms', 'legs', 'core')
        }

    def log(self, days_ago, exercise, sets, user=None):
        from datetime import date, timedelta
        exercise = self.exercises.get(exercise, exercise)
        workout = Workout.objects.create(user=user or self.user, workout_day=date(2026, 12, 16) - timedelta(days=days_ago))
        PerformedExercise.objects.create(
            workout=workout, exercise=exercise, sets=sets, reps_per_set=[5] * sets, weights_per_set=[100] * sets, weight_unit='lb')

    def log_weekly(self, exercise, sets):
        """`sets` in each of the 8 weeks before the last 7 days, on the first day of each."""
        for week in range(8):
            self.log(13 + 7 * week, exercise, sets)

    def groups(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200, res.data)
        return {g['muscle_group']: g for g in res.json()['groups']}

    def states(self):
        return {name: g['state'] for name, g in self.groups().items()}

    def test_main_muscle_counts_one_and_each_secondary_group_half_once(self):
        bench = Exercise.objects.create(
            name='Bench', muscle_group='chest', secondaryMuscles=['triceps', 'Forearms', 'shoulders', 'chest', 'unknown'])
        self.log(0, bench, 3)
        groups = self.groups()
        self.assertEqual(list(groups), ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'])
        self.assertEqual({name: g['recent_sets'] for name, g in groups.items()},
                         {'chest': 3, 'back': 0, 'shoulders': 1.5, 'arms': 1.5, 'legs': 0, 'core': 0})
        self.assertIsNone(groups['arms']['last_trained'])  # only as a secondary muscle

    def test_states_against_the_usual_week(self):
        for group in ('chest', 'back', 'shoulders', 'legs'):
            self.log_weekly(group, 4)
        self.log(6, 'chest', 5)
        self.log(0, 'back', 4)
        self.log(0, 'shoulders', 2)
        self.log(0, 'legs', 1)
        groups = self.groups()
        self.assertEqual(groups['chest'], groups['chest'] | {
            'muscle_group': 'chest', 'recent_sets': 5, 'usual_sets': 4, 'last_trained': '2026-12-10', 'days_since': 6, 'state': 'above'})
        self.assertEqual(self.states(), {
            'chest': 'above', 'back': 'usual', 'shoulders': 'usual', 'legs': 'less', 'arms': 'none', 'core': 'none'})

    def test_the_usual_week_covers_only_the_eight_weeks_before(self):
        self.log(62, 'chest', 8)
        self.log(63, 'chest', 80)
        self.log(7, 'chest', 8)
        self.assertEqual(self.groups()['chest']['usual_sets'], 2)

    def test_untrained_for_ten_days_is_less(self):
        self.log(400, 'core', 3)
        self.log(62, 'legs', 1)
        self.log(10, 'back', 1)
        self.log(9, 'arms', 1)
        self.log(0, 'chest', 3)
        self.log(0, Exercise.objects.create(name='Deadlift-ish', muscle_group='legs', secondaryMuscles=['lats']), 4)
        groups = self.groups()
        self.assertEqual((groups['back']['state'], groups['back']['days_since']), ('above', 10))  # secondary sets count
        self.assertEqual((groups['core']['state'], groups['core']['last_trained']), ('less', '2025-11-11'))
        self.assertEqual(groups['arms']['state'], 'less')  # under half its usual

    def test_a_week_off_is_judged_by_the_ten_days_only(self):
        self.log_weekly('chest', 4)
        self.log_weekly('back', 4)
        self.log(9, 'back', 4)
        self.assertEqual((self.states()['chest'], self.states()['back']), ('less', 'resting'))

    def test_weekly_training_from_day_one_has_the_right_usual(self):
        for sessions in (3, 4, 6, 9):
            with self.subTest(sessions):
                Workout.objects.filter(user=self.user).delete()
                for week in range(sessions):
                    self.log(7 * week, 'chest', 8)
                self.assertEqual((self.groups()['chest']['usual_sets'], self.states()['chest']), (8, 'usual'))

    def test_a_group_trained_weekly_as_secondary_is_not_neglected_for_an_old_main_day(self):
        row = Exercise.objects.create(name='Row', muscle_group='back', secondaryMuscles=['biceps'])
        self.log(90, 'arms', 3)
        self.log_weekly(row, 8)
        self.log(0, row, 8)
        arms = self.groups()['arms']
        self.assertEqual((arms['recent_sets'], arms['usual_sets'], arms['state']), (4, 4, 'usual'))

    def test_a_group_without_a_usual_yet_is_not_above_it(self):
        self.log(14, 'legs', 8)  # in the part week that is left out
        self.log(7, 'chest', 8)
        self.log(0, 'legs', 8)
        self.assertEqual((self.groups()['legs']['usual_sets'], self.states()['legs']), (0, 'new'))

    def test_cardio_history_is_not_strength_history(self):
        run = Exercise.objects.create(name='Run', muscle_group='legs', category='cardio')
        self.log(140, run, 0)
        self.log(10, 'chest', 4)
        self.log(0, 'chest', 4)
        self.assertEqual(self.states()['chest'], 'new')

    def test_odd_secondary_muscles_are_ignored(self):
        for odd in ([None], [1], 5, [['x']], {'a': 1}):
            self.log(0, Exercise.objects.create(name=f'Odd {odd}', muscle_group='chest', secondaryMuscles=odd), 1)
        self.assertEqual(self.groups()['chest']['recent_sets'], 5)

    def test_short_history(self):
        self.log(12, 'chest', 4)
        self.log(0, 'back', 2)
        groups = self.groups()
        self.assertEqual((groups['chest']['state'], groups['back']['state'], groups['legs']['state']), ('new', 'new', 'none'))
        self.assertIsNone(groups['back']['usual_sets'])
        self.log(13, 'back', 2)  # one full week before the last 7 days
        self.assertEqual((self.groups()['back']['usual_sets'], self.groups()['back']['state']), (2, 'usual'))
        self.log(20, 'back', 2)  # two weeks
        self.assertEqual(self.groups()['back']['usual_sets'], 2)
        self.assertEqual(self.groups()['chest']['usual_sets'], 2)

    def test_a_group_trained_only_as_secondary_is_compared_too(self):
        row = Exercise.objects.create(name='Row', muscle_group='back', secondaryMuscles=['biceps'])
        self.log_weekly(row, 4)
        self.log(0, row, 4)
        arms = self.groups()['arms']
        self.assertEqual((arms['recent_sets'], arms['usual_sets'], arms['state'], arms['last_trained']), (2, 2, 'usual', None))

    def test_cardio_other_users_and_later_workouts_do_not_count(self):
        run = Exercise.objects.create(name='Run', muscle_group='legs', category='cardio', secondaryMuscles=['abdominals'])
        self.log(0, run, 0)
        self.log(-1, 'chest', 3)
        self.log(0, 'back', 3, user=User.objects.create_user(username='balance2', password='password123'))
        self.assertEqual(set(self.states().values()), {'none'})

    def test_queries_do_not_grow_with_history(self):
        self.log_weekly('chest', 3)
        with self.assertNumQueries(4):
            self.groups()
        for group in self.exercises:
            self.log_weekly(group, 3)
        with self.assertNumQueries(4):
            self.groups()

    def test_bad_date_and_signed_out(self):
        self.assertEqual(self.client.get('/api/analytics/muscle-balance/?today=soon').status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)


class StrengthGoalReachedTests(APITestCase):
    """A Strength Goal is reached by a logged set in a workout saved after the goal was set."""
    url = "/api/strength-goals/"
    today = "2026-12-16"

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.squat = Exercise.objects.create(name="Squat", muscle_group="legs")
        self.pullup = Exercise.objects.create(name="Pull Up X", muscle_group="back", body_weight_share=100)
        self.client.force_authenticate(self.user)

    def call(self, method, url, status, data=None):
        res = getattr(self.client, method)(url, data, format="json")
        self.assertEqual(res.status_code, status, getattr(res, "data", None))
        return res.json() if res.content else None

    def set_goal(self, weight=225, reps=5, exercise=None, unit="lb"):
        return self.call("post", self.url, 201, {
            "exercise_id": (exercise or self.bench).id, "weight": weight, "weight_unit": unit, "reps": reps,
            "today": self.today})

    def row(self, weight, reps, exercise=None, unit="lb"):
        return {"exercise_id": (exercise or self.bench).id, "sets": 1, "reps_per_set": [reps],
                "weights_per_set": [weight], "weight_unit": unit}

    def log(self, weight=225, reps=5, exercise=None, unit="lb", day=16, status=201):
        return self.call("post", "/api/workouts/", status, {
            "name": "W", "date": f"2026-12-{day:02}T12:00:00Z", "workout_day": f"2026-12-{day:02}",
            "performed_exercises": [self.row(weight, reps, exercise, unit)]})

    def active(self):
        return [g["id"] for g in self.call("get", f"{self.url}?today={self.today}", 200)]

    def reached(self):
        return self.call("get", f"{self.url}reached/", 200)

    def assertReachedBy(self, goal, workout):
        self.assertEqual([(g["id"], g["workout_id"]) for g in self.reached()], [(goal["id"], workout["id"])])
        self.assertEqual(self.active(), [])

    def assertActive(self, goal):
        self.assertEqual(self.active(), [goal["id"]])
        self.assertEqual(self.reached(), [])

    def test_only_a_set_at_or_above_weight_and_reps_reaches_it(self):
        goal = self.set_goal()
        for weight, reps in ((220, 5), (225, 4), (300, 1), (100, 12)):
            self.assertEqual(self.log(weight, reps)["reached_goals"], [])
        self.assertActive(goal)
        workout = self.log(230, 6)
        expected = {"id": goal["id"], "exercise": goal["exercise"], "weight": 225.0, "weight_unit": "lb",
                    "reps": 5, "reached_on": "2026-12-16", "workout_id": workout["id"]}
        self.assertEqual(workout["reached_goals"], [expected])
        self.assertEqual(self.reached(), [expected])
        self.assertEqual(self.active(), [])
        # later workouts that meet it too are no second celebration
        self.assertEqual(self.log(250, 5)["reached_goals"], [])
        self.assertReachedBy(goal, workout)

    def test_another_unit_counts_as_shown(self):
        goal = self.set_goal(135)
        self.assertReachedBy(goal, self.log(61.2, 5, unit="kg"))

    def test_a_backdated_workout_saved_after_the_goal_counts(self):
        goal = self.set_goal()
        workout = self.log(day=2)
        self.assertReachedBy(goal, workout)
        self.assertEqual(self.reached()[0]["reached_on"], "2026-12-02")

    def test_a_workout_saved_before_the_goal_or_its_last_edit_never_counts(self):
        before = self.log(200)
        goal = self.set_goal()
        between = self.log(210)
        self.call("patch", f"{self.url}{goal['id']}/", 200,
                  {"weight": 230, "weight_unit": "lb", "reps": 5, "today": self.today})
        for workout in (before, between):
            row = workout["performed_exercises"][0]
            self.call("patch", f"/api/performed-exercises/{row['id']}/", 200, {"weights_per_set": [240]})
        self.assertActive(goal)
        self.assertReachedBy(goal, self.log(230))

    def test_deleting_the_workout_makes_the_goal_active_again(self):
        goal = self.set_goal()
        workout = self.log()
        self.call("delete", f"/api/workouts/{workout['id']}/", 204)
        self.assertActive(goal)
        self.assertIsNone(StrengthGoal.objects.get().reached_on)

    def test_another_later_workout_takes_over(self):
        goal = self.set_goal()
        first, second = self.log(day=15), self.log(day=16)
        self.call("delete", f"/api/workouts/{first['id']}/", 204)
        self.assertReachedBy(goal, second)
        self.assertEqual(self.reached()[0]["reached_on"], "2026-12-16")

    def test_changing_exercises_keeps_it_in_step(self):
        goal = self.set_goal()
        workout = self.log(200)
        row = f"/api/performed-exercises/{workout['performed_exercises'][0]['id']}/"
        self.call("patch", row, 200, {"weights_per_set": [225]})
        self.assertReachedBy(goal, workout)
        self.call("patch", row, 200, {"weights_per_set": [200]})
        self.assertActive(goal)
        added = self.call("post", "/api/performed-exercises/", 201, {"workout": workout["id"], **self.row(225, 5)})
        self.assertReachedBy(goal, workout)
        self.call("delete", f"/api/performed-exercises/{added['id']}/", 204)
        self.assertActive(goal)

    def test_moving_a_row_to_another_exercise_updates_both_goals(self):
        bench, squat = self.set_goal(), self.set_goal(exercise=self.squat)
        workout = self.log()
        row = workout["performed_exercises"][0]
        self.call("patch", f"/api/performed-exercises/{row['id']}/", 200, {"exercise_id": self.squat.id})
        self.assertEqual(self.active(), [bench["id"]])
        self.assertEqual([g["id"] for g in self.reached()], [squat["id"]])

    def test_reached_goals_free_a_place_and_may_come_back_as_a_fourth(self):
        self.set_goal()
        self.set_goal(exercise=self.squat)
        self.set_goal(300)
        workout = self.log()
        self.set_goal(310)
        self.call("delete", f"/api/workouts/{workout['id']}/", 204)
        self.assertEqual(len(self.active()), 4)
        refused = {"exercise_id": self.bench.id, "weight": 400, "weight_unit": "lb", "reps": 1, "today": self.today}
        self.assertEqual(self.call("post", self.url, 400, refused)["error"]["code"], "goal_limit")

    def test_with_a_body_weight_only_sets_that_have_one_count(self):
        from .models import BodyWeightEntry
        entry = BodyWeightEntry.objects.create(user=self.user, date=date(2026, 12, 10), weight=180, weight_unit="lb")
        goal = self.set_goal(25, 5, exercise=self.pullup)
        self.log(45, 5, exercise=self.pullup, day=5)  # no body weight known that day
        self.assertActive(goal)
        workout = self.log(25, 5, exercise=self.pullup)
        self.assertReachedBy(goal, workout)
        entry.delete()
        self.assertReachedBy(goal, workout)

    def test_without_a_body_weight_every_set_counts(self):
        goal = self.set_goal(0, 10, exercise=self.pullup)
        self.assertReachedBy(goal, self.log(0, 10, exercise=self.pullup))

    def test_an_older_release_can_still_save(self):
        """The columns have a default in the database: during a deploy the previous release doesn't send them."""
        from django.db import connection
        for table, column in (('workouts_workout', 'saved_at'), ('workouts_strengthgoal', 'counts_from')):
            with connection.cursor() as cursor:
                info = {c.name: c for c in connection.introspection.get_table_description(cursor, table)}
            self.assertIsNotNone(info[column].default, column)

    def test_reached_newest_first_and_removable_but_not_editable(self):
        older = self.set_goal()
        self.log(day=14)
        newer = self.set_goal(315, exercise=self.squat)
        self.log(315, exercise=self.squat, day=15)
        self.assertEqual([g["id"] for g in self.reached()], [newer["id"], older["id"]])
        detail = f"{self.url}{older['id']}/"
        self.call("patch", detail, 404, {"reps": 6, "today": self.today})
        self.call("delete", detail, 204)
        self.assertEqual([g["id"] for g in self.reached()], [newer["id"]])

    def test_deleting_the_exercise_removes_its_reached_goal(self):
        self.set_goal()
        self.log()
        self.bench.delete()
        self.assertEqual(StrengthGoal.objects.count(), 0)

    def test_private(self):
        goal = self.set_goal()
        workout = self.log()
        friend = User.objects.create_user(username="friend", password="pw")
        Friendship.objects.create(user_low=self.user, user_high=friend)
        # When a workout was saved decides whether it reaches a goal, and is private. Only a Feed Item has the key, for
        # "5 h ago": null for an older or late-logged workout, to the minute for a fresh one.
        now = datetime(2026, 12, 16, 18, 0, 30, 5, tzinfo=dt_timezone.utc)
        for case, saved_at, day, shown in (
            ("older", now - timedelta(days=2), date(2026, 12, 14), None),
            ("logged late", now - timedelta(hours=1), date(2026, 12, 9), None),
            ("fresh", now - timedelta(hours=1), date(2026, 12, 16), datetime(2026, 12, 16, 17, 0, tzinfo=dt_timezone.utc)),
        ):
            Workout.objects.filter(pk=workout["id"]).update(saved_at=saved_at, workout_day=day)
            for viewer in (self.user, friend):
                with self.subTest(case, viewer=viewer.username), patch("django.utils.timezone.now", return_value=now):
                    self.client.force_authenticate(viewer)
                    item = self.call("get", "/api/feed/", 200)["results"][0]
                    whole = self.call("get", f"/api/feed/workouts/{workout['id']}/", 200)
                    self.assertEqual(item["saved_at"] and datetime.fromisoformat(item["saved_at"].replace("Z", "+00:00")), shown)
                    self.assertNotIn("saved_at", whole)
                    self.assertNotIn("goal", str(item))
                    self.assertNotIn("goal", str(whole))
        self.client.force_authenticate(self.user)
        own = self.call("get", f"/api/workouts/{workout['id']}/", 200)
        self.assertNotIn("goal", str(own))
        self.assertNotIn("saved_at", own)
        other = User.objects.create_user(username="other", password="pw")
        self.client.force_authenticate(other)
        self.assertEqual(self.reached(), [])
        self.call("delete", f"{self.url}{goal['id']}/", 404)
        self.log()  # someone else's set
        self.client.force_authenticate(self.user)
        self.assertReachedBy(goal, workout)
        self.client.force_authenticate(None)
        self.call("get", f"{self.url}reached/", 401)

    def test_a_failed_save_records_nothing(self):
        from unittest.mock import patch
        goal = self.set_goal()
        with patch("workouts.serializers.StrengthGoalService.sync_reached", side_effect=RuntimeError):
            self.log(status=500)
        self.assertFalse(Workout.objects.exists())
        self.assertActive(goal)


class BestLiftsAPITests(APITestCase):
    """/api/analytics/best-lifts/: each exercise's Heaviest Lift, plus bodyweight and cardio bests."""
    url = '/api/analytics/best-lifts/'
    today = '2026-03-01'

    def setUp(self):
        self.user = User.objects.create_user(username='best', password='password123')
        self.client.force_authenticate(self.user)
        self.squat = Exercise.objects.create(name='Best squat', muscle_group='legs')
        self.bench = Exercise.objects.create(name='Best bench', muscle_group='chest')
        self.pullup = Exercise.objects.create(name='Best pull-up', muscle_group='back', body_weight_share=100)
        self.run = Exercise.objects.create(name='Best run', muscle_group='legs', category='cardio')

    def workout(self, day, user=None):
        day = date.fromisoformat(day)
        workout = Workout.objects.create(user=user or self.user, workout_day=day)
        Workout.objects.filter(pk=workout.pk).update(
            date=datetime(day.year, day.month, day.day, 18, tzinfo=dt_timezone.utc))
        return workout

    def lift(self, day, exercise, *sets, unit='lb', body_weight=None, user=None):
        """`sets` are (weight, reps)."""
        PerformedExercise.objects.create(
            workout=self.workout(day, user), exercise=exercise, sets=len(sets), weights_per_set=[w for w, _ in sets],
            reps_per_set=[r for _, r in sets], weight_unit=unit, body_weight_used=body_weight,
            body_weight_used_unit='lb' if body_weight else None)

    def cardio(self, day, distance, seconds, unit='mi', exercise=None):
        PerformedExercise.objects.create(
            workout=self.workout(day), exercise=exercise or self.run, sets=0, reps_per_set=[], weights_per_set=[],
            distance=distance, distance_unit=unit if distance else None, duration_sec=seconds)

    def best(self, group=None):
        res = self.client.get(self.url, {'today': self.today})
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()[group] if group else res.json()

    def shown(self, group='lifts'):
        """(exercise, weight, reps, day, is_new) of each row."""
        return [(row['exercise_name'], row['set']['weight'], row['set']['reps'], row['workout_day'], row['is_new'])
                for row in self.best(group)]

    def test_signed_in_only_and_empty_for_a_new_user(self):
        self.assertEqual(self.best(), {'lifts': [], 'bodyweight': [], 'cardio': []})
        self.assertEqual(self.client.get(self.url, {'today': 'soon'}).status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url, {'today': self.today}).status_code, 401)

    def test_one_row_per_exercise_with_its_set_as_entered(self):
        self.lift('2025-01-01', self.squat, (100, 8), (130, 3), (130, 5), unit='kg')
        self.lift('2025-01-03', self.squat, (275, 10))
        self.assertEqual(self.best('lifts'), [{
            'exercise_id': self.squat.id, 'exercise_name': 'Best squat', 'is_custom': False,
            'set': {'weight': 130.0, 'reps': 5, 'weight_unit': 'kg'},
            'workout_day': '2025-01-01', 'is_new': False, 'milestone': None,
        }])

    def test_every_row_says_whether_its_exercise_is_custom(self):
        mine = Exercise.objects.create(name='Barbell Best Press', muscle_group='chest', is_custom=True, owner=self.user)
        my_run = Exercise.objects.create(
            name='Best trail run', muscle_group='legs', category='cardio', is_custom=True, owner=self.user)
        self.lift('2025-01-01', mine, (100, 5))
        self.lift('2025-01-01', self.squat, (90, 5))
        self.lift('2025-01-02', self.pullup, (0, 8), body_weight=180)
        self.cardio('2025-01-03', 3, 1500, exercise=my_run)
        self.cardio('2025-01-04', 2, 1000)
        best = self.best()
        self.assertEqual([(row['exercise_name'], row['is_custom']) for group in ('lifts', 'bodyweight', 'cardio')
                          for row in best[group]],
                         [('Barbell Best Press', True), ('Best squat', False), ('Best pull-up', False),
                          ('Best trail run', True), ('Best run', False)])

    def test_heaviest_first_across_units_then_reps_then_name(self):
        self.lift('2025-01-01', self.squat, (100, 5), unit='kg')
        self.lift('2025-01-02', self.bench, (215, 5))
        row = Exercise.objects.create(name='Best a-row', muscle_group='back')
        self.lift('2025-01-03', row, (215, 5))
        press = Exercise.objects.create(name='Best press', muscle_group='shoulders')
        self.lift('2025-01-04', press, (215, 6))
        self.assertEqual([r[0] for r in self.shown()], ['Best squat', 'Best press', 'Best a-row', 'Best bench'])

    def test_equal_weight_more_reps_wins_and_a_repeat_keeps_the_first_day(self):
        self.lift('2025-01-01', self.squat, (225, 5))
        self.lift('2025-01-02', self.squat, (225, 5))
        self.lift('2025-01-03', self.bench, (100, 3), unit='kg')  # reads 220.5 lb
        self.lift('2025-01-04', self.bench, (220.5, 5))
        self.assertEqual(self.shown(), [
            ('Best squat', 225.0, 5, '2025-01-01', False), ('Best bench', 220.5, 5, '2025-01-04', False)])

    def test_new_for_thirty_days_after_beating_an_earlier_workout(self):
        self.lift('2025-01-01', self.squat, (200, 5))
        self.lift('2026-01-31', self.squat, (210, 5))  # 30 days counting today
        self.lift('2025-01-01', self.bench, (150, 5))
        self.lift('2026-01-30', self.bench, (160, 5))
        self.assertEqual([r[4] for r in self.shown()], [True, False])

    def test_a_first_workout_is_never_new(self):
        self.lift('2026-02-27', self.squat, (200, 5), (250, 5))
        self.lift('2026-02-28', self.squat, (200, 5))
        self.assertEqual(self.shown(), [('Best squat', 250.0, 5, '2026-02-27', False)])

    def test_more_reps_is_not_new_but_keeps_a_recent_weight_new(self):
        self.lift('2025-01-01', self.squat, (225, 3))
        self.lift('2026-02-27', self.squat, (225, 5))
        self.lift('2025-01-01', self.bench, (150, 5))
        self.lift('2026-02-20', self.bench, (160, 3))
        self.lift('2026-02-27', self.bench, (160, 5))
        self.assertEqual(self.shown(), [
            ('Best squat', 225.0, 5, '2026-02-27', False), ('Best bench', 160.0, 5, '2026-02-27', True)])

    def test_an_invisible_difference_is_not_new(self):
        self.lift('2025-01-01', self.squat, (100, 5), unit='kg')
        self.lift('2026-02-27', self.squat, (220.5, 5))
        self.assertEqual(self.shown(), [('Best squat', 100.0, 5, '2025-01-01', False)])

    def test_sets_without_weight_or_reps_are_no_lift(self):
        self.lift('2026-02-27', self.squat, (0, 20), (300, 0))
        self.assertEqual(self.best(), {'lifts': [], 'bodyweight': [], 'cardio': []})

    def test_bodyweight_shows_added_weight_else_most_reps(self):
        pushup = Exercise.objects.create(name='Best push-up', muscle_group='chest', body_weight_share=60)
        self.lift('2025-01-01', pushup, (0, 20), body_weight=180)
        self.lift('2026-02-20', pushup, (0, 22), body_weight=180)
        self.lift('2025-01-01', self.pullup, (25, 6), body_weight=180)
        self.lift('2025-01-02', self.pullup, (0, 30), body_weight=180)
        self.assertEqual(self.best('lifts'), [])
        self.assertEqual([r['kind'] for r in self.best('bodyweight')], ['added', 'reps'])
        self.assertEqual(self.shown('bodyweight'), [
            ('Best pull-up', 25.0, 6, '2025-01-01', False), ('Best push-up', 0.0, 22, '2026-02-20', True)])

    def test_weight_logged_without_a_body_weight_is_not_called_added(self):
        """As for Personal Records: before Body Weight Used, people logged their own weight there."""
        self.lift('2025-01-01', self.pullup, (180, 8))
        [row] = self.best('bodyweight')
        self.assertEqual((row['kind'], row['set']['reps']), ('reps', 8))

    def test_cardio_slightly_further_beats_faster(self):
        self.cardio('2025-01-01', '5.00', 1500, unit='km')
        self.cardio('2026-02-20', '5.01', 1600, unit='km')
        [row] = self.best('cardio')
        self.assertEqual((row['entry']['distance'], row['is_new']), (5.01, True))

    def test_cardio_longest_distance_with_its_own_time(self):
        self.cardio('2025-01-01', 3, 1200)
        self.cardio('2026-02-20', 5, 1800, unit='km')  # 3.11 mi
        self.cardio('2026-02-21', 1, 300)
        self.cardio('2026-02-22', None, 9000)
        self.assertEqual(self.best('cardio'), [{
            'exercise_id': self.run.id, 'exercise_name': 'Best run', 'is_custom': False,
            'entry': {'distance': 5.0, 'distance_unit': 'km', 'duration_sec': 1800},
            'workout_day': '2026-02-20', 'is_new': True,
        }])

    def test_small_groups_hold_three_rows(self):
        for n in range(4):
            self.cardio('2025-01-01', 2 + n, 1800, exercise=Exercise.objects.create(
                name=f'Best machine {n}', muscle_group='legs', category='cardio'))
            self.lift('2025-01-01', Exercise.objects.create(
                name=f'Best dip {n}', muscle_group='chest', body_weight_share=100), (0, 10 + n), body_weight=180)
        best = self.best()
        self.assertEqual([r['exercise_name'][-1] for r in best['cardio']], ['3', '2', '1'])
        self.assertEqual([r['exercise_name'][-1] for r in best['bodyweight']], ['3', '2', '1'])

    def milestone_of(self, weight, unit='lb', entry=None, equipment='barbell', **fields):
        """The milestone of one lift on 2025-06-10; `entry` is (weight, unit) weighed that day."""
        Workout.objects.filter(user=self.user).delete()
        BodyWeightEntry.objects.filter(user=self.user).delete()
        if entry:
            BodyWeightEntry.objects.create(user=self.user, date='2025-06-10', weight=entry[0], weight_unit=entry[1])
        exercise = Exercise.objects.create(name='Bar lift', muscle_group='legs', equipment=equipment, **fields)
        self.lift('2025-06-10', exercise, (weight, 3), unit=unit)
        milestone = self.best('lifts')[0]['milestone']
        return milestone and (milestone['kind'], milestone['value'])

    def test_plate_milestones_in_the_unit_of_the_set(self):
        for weight, unit, plates in [
            (134.9, 'lb', None), (135, 'lb', 1), (224.9, 'lb', 1), (225, 'lb', 2), (315, 'lb', 3), (405, 'lb', 4),
            (495, 'lb', 5), (59.9, 'kg', None), (60, 'kg', 1), (99.9, 'kg', 1), (100, 'kg', 2), (140, 'kg', 3),
            (180, 'kg', 4), (220, 'kg', 5), (102.5, 'lb', None),
        ]:
            with self.subTest(weight=weight, unit=unit):
                self.assertEqual(self.milestone_of(weight, unit), plates and ('plates', plates))

    def test_body_weight_milestones_win_over_plates(self):
        for weight, unit, entry, expected in [
            (225, 'lb', ('150.0', 'lb'), ('body_weight', 1.5)),
            (224.9, 'lb', ('150.0', 'lb'), ('body_weight', 1)),
            (149.9, 'lb', ('150.0', 'lb'), ('plates', 1)),  # under 1x: the plates still count
            (130, 'lb', ('150.0', 'lb'), None),
            (375, 'lb', ('150.0', 'lb'), ('body_weight', 2.5)),
            (105.3, 'kg', ('70.2', 'kg'), ('body_weight', 1.5)),
            (100, 'kg', ('220.4', 'lb'), ('body_weight', 1)),  # 220.46 lb
            (100, 'kg', ('220.5', 'lb'), ('plates', 2)),  # a hair under, though it reads 220.5 lb
            (220.5, 'lb', ('100.0', 'kg'), ('body_weight', 1)),
        ]:
            with self.subTest(weight=weight, unit=unit, entry=entry):
                self.assertEqual(self.milestone_of(weight, unit, entry), expected)

    def test_body_weight_comes_from_the_entry_on_or_before_that_day(self):
        self.squat.equipment = 'barbell'
        self.squat.save()
        self.lift('2025-06-10', self.squat, (300, 3))
        other = User.objects.create_user(username='other-best', password='password123')
        BodyWeightEntry.objects.create(user=other, date='2025-06-10', weight='100.0', weight_unit='lb')
        BodyWeightEntry.objects.create(user=self.user, date='2025-06-11', weight='100.0', weight_unit='lb')
        self.assertEqual(self.best('lifts')[0]['milestone'], {'kind': 'plates', 'value': 2})
        BodyWeightEntry.objects.create(user=self.user, date='2025-01-01', weight='120.0', weight_unit='lb')
        self.assertEqual(self.best('lifts')[0]['milestone'], {'kind': 'body_weight', 'value': 2.5})
        BodyWeightEntry.objects.create(user=self.user, date='2025-06-09', weight='150.0', weight_unit='lb')
        self.assertEqual(self.best('lifts')[0]['milestone'], {'kind': 'body_weight', 'value': 2})

    def test_only_barbell_strength_exercises_have_milestones(self):
        for equipment in (None, 'dumbbell', 'e-z curl bar', 'machine'):
            with self.subTest(equipment=equipment):
                self.assertIsNone(self.milestone_of(405, entry=('150.0', 'lb'), equipment=equipment))
        Exercise.objects.filter(id__in=[self.pullup.id, self.run.id]).update(equipment='barbell')
        self.lift('2025-06-10', self.pullup, (225, 3), body_weight='150.0')
        self.cardio('2025-06-11', 3, 1500)
        self.assertNotIn('milestone', self.best('bodyweight')[0])
        self.assertNotIn('milestone', self.best('cardio')[0])

    def test_only_the_users_own_workouts(self):
        other = User.objects.create_user(username='other-best', password='password123')
        self.lift('2026-02-01', self.squat, (100, 5), user=other)
        self.lift('2026-02-02', self.squat, (200, 5))
        self.lift('2026-02-03', self.squat, (300, 5), user=other)
        self.assertEqual(self.shown(), [('Best squat', 200.0, 5, '2026-02-02', False)])

    def test_two_queries_however_long_the_history(self):
        Exercise.objects.filter(id__in=[self.squat.id, self.bench.id]).update(equipment='barbell')
        for n in range(12):
            BodyWeightEntry.objects.create(
                user=self.user, date=date(2024, 12, 1 + n), weight='150.0', weight_unit='lb')
            self.lift('2025-01-01', self.squat, (200 + n, 5))
            self.lift('2025-01-01', self.bench, (100 + n, 5))
            self.cardio('2025-01-01', 3 + n, 1800)
        with CaptureQueriesContext(connection) as queries:
            self.best()
        self.assertEqual(len(queries), 2)


class NextStepAPITests(HabitGoalTestCase):
    """/api/next-step/: at most one suggestion, in a fixed order, and "Not now"."""
    url = '/api/next-step/'

    def setUp(self):
        super().setUp()
        self.bench = Exercise.objects.create(name='Bench', muscle_group='chest')
        self.squat = Exercise.objects.create(name='Squat', muscle_group='legs')
        self.row = Exercise.objects.create(name='Row', muscle_group='back')

    def log(self, exercise, *days_ago, weight=200, user=None):
        for days in days_ago:
            workout = Workout.objects.create(
                user=user or self.user, workout_day=date.fromisoformat(self.today) - timedelta(days=days))
            PerformedExercise.objects.create(
                workout=workout, exercise=exercise, sets=1, reps_per_set=[1], weights_per_set=[weight], weight_unit='lb')

    def aim(self, exercise, user=None):
        return StrengthGoal.objects.create(
            user=user or self.user, exercise=exercise, weight=400, weight_unit='lb', reps=1)

    def step(self, today=None):
        return self.get(today)['next_step']

    def topic(self, today=None):
        step = self.step(today)
        return step and step['topic']

    def dismissed(self, topic, day, count=1):
        from workouts.models import NextStepDismissal
        return NextStepDismissal.objects.create(user=self.user, topic=topic, last_dismissed_on=day, count=count)

    def not_now(self, topic, status=204, **body):
        res = self.client.post(f'{self.url}dismiss/', {'topic': topic, 'today': self.today, **body}, format='json')
        self.assertEqual(res.status_code, status, res.content)

    def test_nothing_to_say(self):
        self.assertEqual(self.get(), {'next_step': None})
        self.aim(self.bench)  # never trained
        self.assertIsNone(self.step())

    def test_habit_only_at_last_chance(self):
        self.now('2026-12-19')  # Saturday
        self.had_goal(3)
        self.assertIsNone(self.step())  # missed
        self.train('2026-12-14')
        self.assertEqual(self.step(), {'kind': 'habit', 'topic': 'habit', 'days_left': 2})
        self.train('2026-12-19')
        self.assertIsNone(self.step())  # today is done; a second workout wouldn't count
        self.now('2026-12-20')
        self.assertEqual(self.step(), {'kind': 'habit', 'topic': 'habit', 'days_left': 1})
        self.train('2026-12-20')
        self.assertIsNone(self.step())  # done

    def test_a_planned_rest_day_early_in_the_week_is_left_alone(self):
        self.had_goal(6)
        for day, expected in (('2026-12-15', None), ('2026-12-18', None)):
            self.now(day)
            self.assertEqual(self.topic(), expected, day)

    def test_just_back_from_a_break(self):
        from workouts.models import Break
        self.log(self.bench, 60, 20)
        self.aim(self.bench)
        Break.objects.create(user=self.user, starts_on='2026-11-30', weeks=2)
        self.assertIsNone(self.step())
        self.now('2026-12-21')
        self.assertEqual(self.topic(), f'lift:{self.bench.id}')

    def test_nothing_on_a_break(self):
        from workouts.models import Break
        self.now('2026-12-19')
        self.had_goal(3)
        self.train('2026-12-14')
        self.log(self.squat, 20)
        self.aim(self.squat)
        Break.objects.create(user=self.user, starts_on='2026-12-14', weeks=1)
        self.assertIsNone(self.step())

    def test_order_habit_lift(self):
        self.now('2026-12-19')
        self.had_goal(3)
        self.log(self.bench, 40, 17, 10, 3)
        self.aim(self.bench)
        self.assertEqual(self.topic(), 'habit')
        self.dismissed('habit', '2026-12-18')
        self.assertEqual(self.topic(), f'lift:{self.bench.id}')
        self.dismissed(f'lift:{self.bench.id}', '2026-12-18')
        self.assertIsNone(self.step())

    def test_stalled_lift(self):
        self.log(self.bench, 40, 17, 10, 3)
        self.aim(self.bench)
        step = self.step()
        self.assertEqual((step['kind'], step['reason'], step['days_since']), ('lift', 'stalled', 3))
        self.assertEqual((step['exercise']['id'], step['exercise']['name']), (self.bench.id, 'Bench'))
        self.assertEqual((step['best']['set']['weight'], step['best']['set']['reps']), (200, 1))

    def test_a_best_from_before_the_trend_is_not_where_it_holds(self):
        self.log(self.bench, 200, weight=300)
        self.log(self.bench, 40, 17, 10, 3)
        self.aim(self.bench)
        step = self.step()
        self.assertEqual(step['reason'], 'stalled')
        self.assertIsNone(step['best'])

    def test_untrained_lift_from_the_fourteenth_day(self):
        self.log(self.bench, 14)
        self.aim(self.bench)
        step = self.step()
        self.assertEqual((step['reason'], step['last_trained'], step['days_since']), ('untrained', '2026-12-02', 14))
        self.assertIsNone(self.step('2026-12-15'))

    def test_a_falling_lift_is_left_alone(self):
        self.log(self.bench, 40, weight=300)
        self.log(self.bench, 5, 3)
        self.aim(self.bench)
        self.assertIsNone(self.step())

    def test_the_oldest_goal_comes_first(self):
        self.log(self.bench, 15)
        self.log(self.squat, 30)
        self.aim(self.bench)
        self.aim(self.squat)
        self.assertEqual(self.topic(), f'lift:{self.bench.id}')

    def test_a_neglected_muscle_is_left_to_the_areas_card(self):
        self.log(self.bench, 60, 12)
        self.log(self.squat, 60, 20)
        self.log(self.row, 60, 1)
        self.assertIsNone(self.step())

    def test_old_muscle_dismissals_do_no_harm(self):
        self.log(self.bench, 20)
        self.aim(self.bench)
        self.dismissed('muscle:chest', '2026-12-01', count=3)
        self.assertEqual(self.topic(), f'lift:{self.bench.id}')
        self.not_now('muscle:legs')  # a page opened before the kind went away
        self.assertIsNone(self.step())  # still quiet for the rest of the day
        self.assertEqual(self.topic('2026-12-17'), f'lift:{self.bench.id}')

    def test_not_now_silences_the_day_and_hides_the_topic_for_14_days(self):
        for exercise in (self.squat, self.bench):
            self.log(exercise, 20)
            self.aim(exercise)
        squat, bench = f'lift:{self.squat.id}', f'lift:{self.bench.id}'
        self.not_now(squat)
        self.assertIsNone(self.step())
        self.assertEqual(self.topic('2026-12-17'), bench)
        self.assertEqual(self.topic('2026-12-29'), bench)
        self.assertEqual(self.topic('2026-12-30'), squat)

    def test_a_double_tap_counts_once(self):
        self.not_now('habit')
        self.not_now('habit')
        self.assertEqual([d.count for d in self.user.next_step_dismissals.all()], [1])

    def test_the_third_not_now_is_for_good(self):
        self.log(self.squat, 20)
        self.aim(self.squat)
        for day in ('2026-12-16', '2026-12-30', '2027-01-13'):
            self.now(day)
            self.assertEqual(self.topic(), f'lift:{self.squat.id}')
            self.not_now(f'lift:{self.squat.id}')
        self.assertIsNone(self.step('2027-12-01'))

    def set_bench_goal(self):
        res = self.client.post('/api/strength-goals/', {
            'exercise_id': self.bench.id, 'weight': 300, 'weight_unit': 'lb', 'reps': 1, 'today': self.today,
        }, format='json')
        self.assertEqual(res.status_code, 201, res.content)

    def test_a_new_goal_clears_only_its_lift(self):
        self.log(self.bench, 20)
        self.dismissed(f'lift:{self.bench.id}', '2026-12-01', count=3)
        other = self.dismissed(f'lift:{self.squat.id}', '2026-12-01', count=3)
        self.set_bench_goal()
        self.assertEqual(self.topic(), f'lift:{self.bench.id}')
        other.refresh_from_db()
        self.assertEqual(other.count, 3)

    def test_a_new_goal_does_not_end_the_quiet_day(self):
        self.log(self.bench, 20)
        self.not_now(f'lift:{self.bench.id}')
        self.set_bench_goal()
        self.assertIsNone(self.step())
        self.assertEqual(self.topic('2026-12-17'), f'lift:{self.bench.id}')

    def test_refused_dismissals(self):
        other = User.objects.create_user(username='other', password='password123')
        hidden = Exercise.objects.create(name='Theirs', muscle_group='legs', is_custom=True, owner=other)
        for topic in ('', 'habit:1', 'muscle:neck', 'muscle:', 'lift:', 'lift:x', 'lift:0', 'lift:99999999',
                      f'lift:0{self.bench.id}', f'lift:{hidden.id}', 'x' * 50):
            self.not_now(topic, status=400)
        for today in ('2026-12-20', 'soon', None):
            self.not_now('habit', status=400, today=today)
        self.assertFalse(self.user.next_step_dismissals.exists())

    def test_private_to_the_user(self):
        other = User.objects.create_user(username='other', password='password123')
        self.log(self.bench, 20, user=other)
        self.aim(self.bench, user=other)
        self.assertIsNone(self.step())
        self.not_now(f'lift:{self.bench.id}')
        self.client.force_authenticate(other)
        self.assertEqual(self.topic(), f'lift:{self.bench.id}')
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.not_now('habit', status=401)

    def test_queries_do_not_grow_with_goals(self):
        self.log(self.row, 20, 1)
        self.log(self.bench, 1)
        self.aim(self.bench)
        with CaptureQueriesContext(connection) as one:
            self.step()
        self.log(self.squat, 1)
        self.aim(self.squat)
        self.aim(self.row)
        with self.assertNumQueries(len(one)):
            self.step()
        self.not_now('habit')
        with self.assertNumQueries(1):  # a quiet day needs nothing else
            self.step()


class NoUserListTests(APITestCase):
    def test_users_cannot_be_listed(self):
        user = User.objects.create_user(username='curious', password='password123')
        self.client.force_authenticate(user)
        for url in ('/api/users/', f'/api/users/{user.pk}/'):
            self.assertEqual(self.client.get(url).status_code, 404)


class FeedMusclesAPITests(APITestCase):
    """The muscle groups a shared workout trained, by the counting rule of Muscle balance."""

    def setUp(self):
        from .services.friendship_service import FriendshipService
        self.viewer = User.objects.create_user(username='muscle_viewer', password='x')
        self.friend = User.objects.create_user(username='muscle_friend', password='x')
        FriendshipService.make_friends(self.viewer, self.friend)
        self.client.force_authenticate(self.viewer)
        self.row = self.exercise('Muscle Row', 'back', secondaryMuscles=['biceps', 'shoulders', 'lats', 'unknown'])
        self.curl = self.exercise('Muscle Curl', 'arms', secondaryMuscles=['forearms'])
        self.squat = self.exercise('Muscle Squat', 'legs', secondaryMuscles=['lower back', 'abdominals'])
        self.run = self.exercise('Muscle Run', 'legs', category='cardio', secondaryMuscles=['abdominals'])

    def exercise(self, name, muscle_group, **fields):
        return Exercise.objects.create(name=name, muscle_group=muscle_group, **fields)

    def log(self, *exercises, sets=1):
        workout = Workout.objects.create(user=self.friend, name='W', date=timezone.now())
        for exercise in exercises:
            cardio = exercise.category == 'cardio'
            n = 0 if cardio else sets
            PerformedExercise.objects.create(
                workout=workout, exercise=exercise, sets=n, reps_per_set=[5] * n, weights_per_set=[100] * n,
                weight_unit=None if cardio else 'lb', duration_sec=600 if cardio else None)
        return workout

    def muscles(self, workout):
        """As the Feed says it; the shared workout must say the same."""
        items = self.client.get('/api/feed/').data['results']
        muscles = next(i for i in items if i['workout_id'] == workout.id)['muscles']
        self.assertEqual(self.client.get(f'/api/feed/workouts/{workout.id}/').data['muscles'], muscles)
        return muscles

    def test_main_and_secondary_groups_in_a_fixed_order(self):
        self.assertEqual(self.muscles(self.log(self.row)), {'main': ['back'], 'secondary': ['shoulders', 'arms']})

    def test_a_group_that_is_main_anywhere_is_not_secondary(self):
        expected = {'main': ['back', 'arms', 'legs'], 'secondary': ['shoulders', 'core']}
        self.assertEqual(self.muscles(self.log(self.squat, self.curl, self.row)), expected)
        self.assertEqual(self.muscles(self.log(self.row, self.curl, self.squat)), expected)

    def test_cardio_and_exercises_without_sets_train_no_group(self):
        nothing = {'main': [], 'secondary': []}
        self.assertEqual(self.muscles(self.log(self.run)), nothing)
        self.assertEqual(self.muscles(self.log(self.row, sets=0)), nothing)
        self.assertEqual(self.muscles(self.log(self.run, self.curl)), {'main': ['arms'], 'secondary': []})

    def test_free_text_secondary_muscles_do_not_break_the_feed(self):
        for junk in ('triceps', {'a': 1}, [None, 3, 'Triceps']):
            odd = self.exercise(f'Odd {junk}', 'chest', secondaryMuscles=junk)
            self.assertEqual(self.muscles(self.log(odd))['main'], ['chest'])

    def test_more_workouts_need_no_more_queries(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        self.log(self.row)
        with CaptureQueriesContext(connection) as one:
            self.client.get('/api/feed/')
        for _ in range(5):
            self.log(self.row, self.curl, self.squat, self.run)
        with self.assertNumQueries(len(one)):
            self.client.get('/api/feed/')

    def test_no_response_tells_anyones_gender(self):
        from .models import UserProfile
        UserProfile.objects.update_or_create(user=self.friend, defaults={'gender': 'female'})
        UserProfile.objects.update_or_create(user=self.viewer, defaults={'gender': 'male'})
        workout = self.log(self.row)
        for url in ('/api/feed/', f'/api/feed/workouts/{workout.id}/', '/api/friends/'):
            body = self.client.get(url).content.decode().lower()
            for word in ('gender', 'male', 'figure'):
                self.assertNotIn(word, body, url)


class FeedHeadlineAPITests(APITestCase):
    """Feed: one headline record per workout, the same for everyone who may see it."""

    def setUp(self):
        from .models import Friendship
        self.viewer = User.objects.create_user(username='viewer', password='x')
        self.friend = User.objects.create_user(username='friend', password='x')
        low, high = sorted([self.viewer, self.friend], key=lambda u: u.id)
        Friendship.objects.create(user_low=low, user_high=high)
        self.bench = self.exercise('Headline Bench')
        self.squat = self.exercise('Headline Squat', muscle_group='legs')
        self.pull_up = self.exercise('Headline Pull Up', muscle_group='back', body_weight_share=100)
        self.day = 0

    def exercise(self, name, muscle_group='chest', **fields):
        return Exercise.objects.create(name=name, muscle_group=muscle_group, **fields)

    def log(self, *rows, user=None):
        """A workout a day after the last one; rows = (exercise, reps, weight, extra fields)."""
        self.day += 1
        workout = Workout.objects.create(
            user=user or self.friend, name=f'W{self.day}',
            date=timezone.now() - timedelta(days=100 - self.day),
        )
        for exercise, reps, weight, extra in rows:
            PerformedExercise.objects.create(workout=workout, exercise=exercise, **{
                'sets': 1, 'reps_per_set': [reps], 'weights_per_set': [weight], 'weight_unit': 'lb', **extra,
            })
        return workout

    def cardio(self, exercise, distance, seconds):
        return (exercise, 0, 0, {'sets': 0, 'reps_per_set': [], 'weights_per_set': [], 'weight_unit': None,
                                 'distance': distance, 'distance_unit': 'km', 'duration_sec': seconds})

    def headline(self, workout, viewer=None):
        self.client.force_authenticate(viewer or self.viewer)
        res = self.client.get('/api/feed/')
        self.assertEqual(res.status_code, 200)
        return next(i for i in res.data['results'] if i['workout_id'] == workout.id)['headline']

    def test_a_workout_without_a_record_has_no_headline(self):
        self.assertIsNone(self.headline(self.log((self.bench, 5, 185, {}))))

    def test_one_exercise_is_one_record_heaviest_before_estimated_1rm(self):
        self.log((self.bench, 5, 185, {}))
        workout = self.log((self.bench, 5, 195, {}))
        self.assertEqual(self.headline(workout), {
            'exercise_id': self.bench.id, 'exercise_name': 'Headline Bench', 'is_custom': False, 'kind': 'heaviest',
            'value': 195.0, 'unit': 'lb', 'gain': 10.0, 'more_records': 0, 'more_lifts': 0,
            'set': {'weight': 195.0, 'reps': 5, 'weight_unit': 'lb', 'uses_body_weight': False},
        })

    def test_the_biggest_relative_gain_leads_and_the_other_exercises_are_counted(self):
        self.log((self.bench, 5, 100, {}), (self.squat, 5, 300, {}))
        workout = self.log((self.squat, 5, 315, {}), (self.bench, 5, 110, {}))  # +5% (15 lb), +10% (10 lb)
        headline = self.headline(workout)
        self.assertEqual((headline['exercise_name'], headline['gain']), ('Headline Bench', 10.0))
        self.assertEqual((headline['more_records'], headline['more_lifts']), (1, 1))

    def test_added_weight_comes_before_reps(self):
        body = {'body_weight_used': 180, 'body_weight_used_unit': 'lb'}
        self.log((self.pull_up, 5, 10, body))
        headline = self.headline(self.log((self.pull_up, 10, 12.5, body)))
        self.assertEqual((headline['kind'], headline['value'], headline['gain']), ('added', 12.5, 2.5))

    def test_kind_order_holds_across_exercises_and_every_real_record_counts(self):
        body = {'body_weight_used': 180, 'body_weight_used_unit': 'lb'}
        self.log((self.pull_up, 5, 10, body), (self.bench, 5, 200, {}))
        # reps double and added weight rises 25%, yet the heaviest bench (+5%) leads
        headline = self.headline(self.log((self.pull_up, 10, 12.5, body), (self.bench, 5, 210, {})))
        self.assertEqual((headline['exercise_name'], headline['kind']), ('Headline Bench', 'heaviest'))
        self.assertEqual(headline['more_records'], 2)  # added + reps; estimates beside them don't count
        self.assertEqual(headline['more_lifts'], 1)  # both are the pull up's: one other lift

    def test_a_custom_exercise_is_marked_so_its_name_is_shown_as_typed(self):
        custom = self.exercise('Barbell Headline Row', muscle_group='back', is_custom=True, owner=self.friend)
        self.log((custom, 5, 100, {}))
        workout = self.log((custom, 5, 110, {}))
        self.assertIs(self.headline(workout)['is_custom'], True)
        self.client.force_authenticate(self.viewer)
        item = next(i for i in self.client.get('/api/feed/').data['results'] if i['workout_id'] == workout.id)
        self.assertEqual([pr['is_custom'] for pr in item['prs']], [True] * len(item['prs']))
        self.assertTrue(item['prs'])

    def test_distance_comes_before_pace_and_both_count(self):
        run = self.exercise('Headline Run', muscle_group='legs', category='cardio')
        self.log(self.cardio(run, 5, 1500))
        headline = self.headline(self.log(self.cardio(run, 6, 1500)))
        self.assertEqual((headline['kind'], headline['more_records'], headline['more_lifts']), ('distance', 1, 0))

    def test_a_faster_pace_gains_the_seconds_saved(self):
        run = self.exercise('Headline Run', muscle_group='legs', category='cardio')
        self.log(self.cardio(run, 5, 1500))
        headline = self.headline(self.log(self.cardio(run, 5, 1400)))
        self.assertEqual((headline['kind'], headline['value'], headline['gain']), ('pace', 280, 20))

    def test_estimated_1rm_leads_only_when_alone_and_carries_the_real_set(self):
        self.log((self.bench, 5, 185, {}), (self.squat, 5, 300, {}))
        alone = self.log((self.bench, 8, 185, {}))
        headline = self.headline(alone)
        self.assertEqual(headline['kind'], 'e1rm')
        self.assertEqual(headline['set'], {'weight': 185.0, 'reps': 8, 'weight_unit': 'lb', 'uses_body_weight': False})
        # bench's estimate rises far more, yet a real weight leads
        both = self.log((self.bench, 12, 185, {}), (self.squat, 5, 301, {}))
        headline = self.headline(both)
        self.assertEqual((headline['exercise_name'], headline['kind'], headline['more_records']),
                         ('Headline Squat', 'heaviest', 1))

    def test_a_friends_bodyweight_estimate_shows_no_number_and_never_outranks(self):
        """Load rose only because body weight did: the friend may learn that it is a record, nothing more."""
        def body(weight):
            return {'body_weight_used': weight, 'body_weight_used_unit': 'lb'}
        self.log((self.pull_up, 8, 0, body(150)), (self.bench, 5, 185, {}))
        alone = self.log((self.pull_up, 8, 0, body(190)))
        self.assertEqual(self.headline(alone), {
            'exercise_id': self.pull_up.id, 'exercise_name': 'Headline Pull Up', 'is_custom': False, 'kind': 'e1rm',
            'value': None, 'unit': 'lb', 'gain': None, 'set': None, 'more_records': 0, 'more_lifts': 0,
        })
        own = self.headline(alone, viewer=self.friend)
        self.assertEqual(own['set'], {'weight': 0.0, 'reps': 8, 'weight_unit': 'lb', 'uses_body_weight': True})
        # its gain is far bigger than the bench's, which must not show: the bench leads for both
        mixed = self.log((self.pull_up, 8, 0, body(250)), (self.bench, 6, 185, {}))
        for viewer in (self.viewer, self.friend):
            self.assertEqual(self.headline(mixed, viewer)['exercise_name'], 'Headline Bench')


class CrewTestCase(APITestCase):
    def setUp(self):
        self.today = datetime.now(dt_timezone.utc).date()
        self.monday = self.today - timedelta(days=self.today.weekday())
        self.ann, self.bob, self.cat = (self.user(name) for name in ("ann", "bob", "cat"))
        self.befriend(self.ann, self.bob)
        self.befriend(self.bob, self.cat)

    def user(self, name):
        return User.objects.create(username=name)

    def befriend(self, a, b):
        from .services.friendship_service import FriendshipService
        FriendshipService.make_friends(a, b)

    def call(self, user, method, path="", data=None, today=None):
        self.client.force_authenticate(user)
        return getattr(self.client, method)(f"/api/crew/{path}?today={today or self.today}", data, format="json")

    def overview(self, user):
        return self.call(user, "get").data

    def start(self, user, name="Early birds"):
        response = self.call(user, "post", data={"name": name})
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["crew"]["id"]

    def invite(self, sender, target):
        return self.call(sender, "put", f"invited/{target.id}/")

    def join(self, inviter, user, crew_id):
        self.assertEqual(self.invite(inviter, user).status_code, 200)
        response = self.call(user, "post", f"invitations/{crew_id}/accept/")
        self.assertEqual(response.status_code, 200, response.data)

    def members(self, user):
        return [m["user"]["username"] for m in self.overview(user)["crew"]["members"]]

    def fill(self, crew_id, inviter, count):
        for i in range(count):
            extra = self.user(f"extra{i}")
            self.befriend(inviter, extra)
            self.join(inviter, extra, crew_id)

    def badge(self, user):
        self.client.force_authenticate(user)
        return self.client.get("/api/social/badge/").data["crew_invitations"]

    def crew_since(self, weeks, *users):
        """A Crew whose first full week was `weeks` weeks ago; it was started the Friday before."""
        started_on = self.monday - timedelta(days=7 * weeks + 3)
        crew = Crew.objects.create(name="Early birds", started_on=started_on)
        for user in users:
            CrewMember.objects.create(crew=crew, user=user, joined_on=started_on)
        return crew

    def train(self, user, weeks_ago, *weekdays):
        """One workout per weekday (0 = Monday), saved in that order."""
        return [
            Workout.objects.create(
                user=user, date=timezone.now(), workout_day=self.monday + timedelta(days=weekday - 7 * weeks_ago))
            for weekday in weekdays
        ]


class CrewAPITests(CrewTestCase):
    """A Crew: start, invite, join, leave, and the trained days its members see of each other (ADR 0007)."""

    def test_login_is_required(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/crew/").status_code, 401)

    def test_start_a_crew(self):
        self.assertEqual(self.overview(self.ann), {"crew": None, "invitations": [], "suggest_start": True})

        crew_id = self.start(self.ann, "  Early   birds ")

        self.assertEqual(self.overview(self.ann), {
            "crew": {
                "id": crew_id,
                "name": "Early birds",
                "max_members": 8,
                "week_starts_on": self.monday.isoformat(),
                "week": {"trained_days": 0, "target": None, "streak": 0, "counts_you": False},
                "members": [{"user": {"id": self.ann.id, "username": "ann"}, "trained_days": [], "is_friend": False}],
                "invited": [],
                "challenge": None,
                "can_propose_for": (self.monday + timedelta(days=7 * (self.today.weekday() > 2))).isoformat(),
            },
            "invitations": [],
            "suggest_start": True,
        })

    def test_crew_names(self):
        for name in ("", "   ", "\u200b", "x" * 31, None, 5 * ["a"]):
            self.assertEqual(self.call(self.ann, "post", data={"name": name}).status_code, 400, name)
        self.start(self.ann, "x" * 30)

    def test_one_crew_per_user(self):
        self.start(self.ann)
        response = self.call(self.ann, "post", data={"name": "Second"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["error"]["code"], "already_in_crew")

    def test_any_member_renames_and_an_outsider_cannot(self):
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)

        self.assertEqual(self.call(self.bob, "patch", data={"name": " Lifters "}).status_code, 200)
        self.assertEqual(self.overview(self.ann)["crew"]["name"], "Lifters")
        self.assertEqual(self.call(self.cat, "patch", data={"name": "Mine"}).status_code, 404)

    def test_invitation_is_seen_by_the_invited_and_the_sender_only(self):
        crew_id = self.start(self.ann)
        self.assertEqual(self.invite(self.ann, self.bob).status_code, 200)
        self.assertEqual(self.invite(self.ann, self.bob).status_code, 200)  # again: no second one

        self.assertEqual(self.overview(self.bob), {
            "crew": None,
            "invitations": [
                {"crew": {"id": crew_id, "name": "Early birds"}, "from": {"id": self.ann.id, "username": "ann"}},
            ],
            "suggest_start": True,
        })
        self.assertEqual(self.overview(self.ann)["crew"]["invited"], [{"id": self.bob.id, "username": "bob"}])
        self.assertEqual(self.badge(self.bob), 1)
        self.assertEqual(self.badge(self.ann), 0)

    def test_a_member_sees_only_their_own_invited_friends(self):
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)
        self.invite(self.bob, self.cat)
        self.assertEqual(self.overview(self.ann)["crew"]["invited"], [])

    def test_two_members_inviting_the_same_friend_read_as_one_invitation(self):
        self.befriend(self.ann, self.cat)
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)
        self.invite(self.ann, self.cat)
        self.invite(self.bob, self.cat)

        self.assertEqual(len(self.overview(self.cat)["invitations"]), 1)
        self.assertEqual(self.badge(self.cat), 1)
        self.call(self.cat, "post", f"invitations/{crew_id}/decline/")
        self.assertEqual(self.overview(self.cat)["invitations"], [])

    def test_only_friends_outside_the_crew_can_be_invited(self):
        self.assertEqual(self.invite(self.ann, self.bob).status_code, 404)  # no crew
        crew_id = self.start(self.ann)
        for target_id in (self.cat.id, self.ann.id, 99999):
            self.assertEqual(self.call(self.ann, "put", f"invited/{target_id}/").status_code, 404)
        self.join(self.ann, self.bob, crew_id)
        self.assertEqual(self.invite(self.ann, self.bob).data["error"]["code"], "already_member")

    def test_accept_decline_and_withdraw_can_be_repeated(self):
        crew_id = self.start(self.ann)
        self.invite(self.ann, self.bob)
        for _ in range(2):
            self.assertEqual(self.call(self.bob, "post", f"invitations/{crew_id}/decline/").status_code, 200)
        self.assertEqual(self.overview(self.ann)["crew"]["invited"], [])
        self.assertEqual(self.call(self.bob, "post", f"invitations/{crew_id}/accept/").status_code, 404)

        self.invite(self.ann, self.bob)
        for _ in range(2):
            self.assertEqual(self.call(self.ann, "delete", f"invited/{self.bob.id}/").status_code, 200)
        self.assertEqual(self.overview(self.bob)["invitations"], [])

        self.join(self.ann, self.bob, crew_id)
        self.assertEqual(self.call(self.bob, "post", f"invitations/{crew_id}/accept/").status_code, 200)
        self.assertEqual(self.members(self.bob), ["bob", "ann"])
        self.assertEqual(self.badge(self.bob), 0)

    def test_joining_needs_an_invitation(self):
        crew_id = self.start(self.ann)
        for wanted in (crew_id, crew_id + 999):
            self.assertEqual(self.call(self.bob, "post", f"invitations/{wanted}/accept/").status_code, 404)

    def test_joining_while_in_another_crew_asks_to_leave_it_first(self):
        crew_id = self.start(self.ann)
        self.start(self.bob, "Night owls")
        self.invite(self.ann, self.bob)

        response = self.call(self.bob, "post", f"invitations/{crew_id}/accept/")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["error"]["code"], "in_another_crew")
        self.assertIn("Night owls", response.data["error"]["message"])
        self.assertEqual(len(self.overview(self.bob)["invitations"]), 1)

        self.call(self.bob, "delete")
        self.assertEqual(self.call(self.bob, "post", f"invitations/{crew_id}/accept/").status_code, 200)

    def test_a_full_crew_keeps_the_invitation_for_later(self):
        crew_id = self.start(self.ann)
        self.invite(self.ann, self.bob)
        self.fill(crew_id, self.ann, 7)
        self.start(self.bob, "Night owls")  # full is said before "leave your crew first"

        response = self.call(self.bob, "post", f"invitations/{crew_id}/accept/")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["error"]["code"], "crew_full")
        self.assertEqual(len(self.members(self.ann)), 8)
        self.assertEqual(len(self.overview(self.bob)["invitations"]), 1)

    def test_leaving_takes_back_own_invitations_and_the_last_one_out_ends_the_crew(self):
        from .models import Crew
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)
        self.invite(self.bob, self.cat)

        self.assertIsNone(self.call(self.bob, "delete").data["crew"])
        self.assertEqual(self.call(self.bob, "delete").status_code, 200)
        self.assertEqual(self.overview(self.cat)["invitations"], [])
        self.assertEqual(self.members(self.ann), ["ann"])

        self.invite(self.ann, self.bob)
        self.call(self.ann, "delete")
        self.assertEqual(self.overview(self.bob)["invitations"], [])
        self.assertFalse(Crew.objects.exists())

    def test_unfriending_ends_the_invitation_but_not_the_membership(self):
        from .services.friendship_service import FriendshipService
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)
        self.invite(self.bob, self.cat)

        FriendshipService.unfriend(self.cat, self.bob.id)
        FriendshipService.unfriend(self.ann, self.bob.id)

        self.assertEqual(self.overview(self.cat)["invitations"], [])
        self.assertEqual(self.members(self.ann), ["ann", "bob"])

    def test_a_removed_account_disappears_from_its_crew(self):
        from .models import Crew
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)
        self.invite(self.bob, self.cat)
        self.bob.delete()
        self.assertEqual(self.members(self.ann), ["ann"])
        self.assertEqual(self.overview(self.cat)["invitations"], [])
        self.ann.delete()
        self.assertFalse(Crew.objects.exists())

    def test_members_see_username_and_trained_days_only(self):
        crew_id = self.start(self.bob)
        self.join(self.bob, self.ann, crew_id)
        self.join(self.bob, self.cat, crew_id)
        tuesday = self.monday + timedelta(days=1)
        for day in (tuesday, tuesday, self.monday + timedelta(days=6),
                    self.monday - timedelta(days=1), self.monday + timedelta(days=7)):
            Workout.objects.create(user=self.cat, workout_day=day, name="Secret Leg Day", total_volume=54321)

        # ann and cat aren't friends. Anything beyond these keys needs a new decision, not a new test value
        self.assertEqual(self.overview(self.ann)["crew"]["members"], [
            {"user": {"id": self.ann.id, "username": "ann"}, "trained_days": [], "is_friend": False},
            {"user": {"id": self.bob.id, "username": "bob"}, "trained_days": [], "is_friend": True},
            {"user": {"id": self.cat.id, "username": "cat"}, "is_friend": False,
             "trained_days": [tuesday.isoformat(), (self.monday + timedelta(days=6)).isoformat()]},
        ])
        self.client.force_authenticate(self.ann)
        feed = self.client.get("/api/feed/").data["results"]
        self.assertNotIn("cat", [item["user"]["username"] for item in feed])
        workout = Workout.objects.filter(user=self.cat).first()
        self.assertEqual(self.client.get(f"/api/feed/workouts/{workout.id}/").status_code, 404)

    def test_only_the_current_week_can_be_asked_for(self):
        self.start(self.ann)
        for days, status in ((-2, 400), (-1, 200), (1, 200), (2, 400)):
            day = self.today + timedelta(days=days)
            self.assertEqual(self.call(self.ann, "get", today=day).status_code, status, days)

    def test_queries_do_not_grow_with_the_crew(self):
        crew_id = self.start(self.ann)
        with CaptureQueriesContext(connection) as alone:
            self.overview(self.ann)
        expected = len(alone)
        self.fill(crew_id, self.ann, 7)
        with self.assertNumQueries(expected):
            self.overview(self.ann)

    def test_the_start_card_can_be_dismissed_per_user(self):
        self.assertEqual(self.call(self.ann, "post", "dismiss-start/").status_code, 204)
        self.assertFalse(self.overview(self.ann)["suggest_start"])
        self.assertTrue(self.overview(self.bob)["suggest_start"])


class PrivateBodyWeightTests(APITestCase):
    """What a friend gets from the Feed and the shared workout says nothing about the owner's body weight (ADR 0008)."""

    BODY_WEIGHTS = {"light": 120, "heavy": 250}

    def setUp(self):
        self.viewer = User.objects.create_user("bwviewer", password="pw12345678")
        self.owners = {}
        for name, weight in self.BODY_WEIGHTS.items():
            owner = User.objects.create_user(f"bw{name}", password="pw12345678")
            Friendship.objects.create(user_low=self.viewer, user_high=owner)
            BodyWeightEntry.objects.create(user=owner, date=date(2026, 1, 1), weight=weight, weight_unit="lb")
            self.owners[name] = owner
        self.pull_up = Exercise.objects.create(name="BW Pull-up", muscle_group="back", body_weight_share=100)
        self.push_up = Exercise.objects.create(name="BW Push-up", muscle_group="chest", body_weight_share=70)
        self.bench = Exercise.objects.create(name="BW Bench", muscle_group="chest")

    def log(self, owner, day, rows):
        """A saved workout; `rows`: [(exercise, weight_unit, [(reps, logged weight)])]."""
        workout = Workout.objects.create(
            user=owner, name="Workout", workout_day=day,
            date=datetime(day.year, day.month, day.day, 12, tzinfo=dt_timezone.utc))
        for exercise, unit, sets in rows:
            PerformedExerciseService.create_performed_exercise({
                "workout": workout, "exercise": exercise, "sets": len(sets), "weight_unit": unit,
                "reps_per_set": [reps for reps, _ in sets], "weights_per_set": [weight for _, weight in sets],
            })
        workout.refresh_from_db()
        return workout

    def random_sessions(self, seed):
        """
        Workouts of random sets. A Bodyweight Exercise's best set only ever gains reps or added weight: then whether
        its estimated 1RM is a record, which a friend may see, doesn't depend on the body weight either.
        """
        rng = random.Random(seed)
        unit = {e: rng.choice(["lb", "kg"]) for e in (self.pull_up, self.push_up, self.bench)}
        best = {e: (rng.randint(3, 6), rng.choice([0, 5])) for e in (self.pull_up, self.push_up)}
        sessions = []
        for _ in range(5):
            rows = []
            for exercise, (reps, added) in best.items():
                best[exercise] = reps, added = reps + rng.randint(0, 1), added + rng.choice([0, 5])
                rows.append((exercise, unit[exercise], [(reps, added), (reps - 1, added)]))
            rows.append((self.bench, unit[self.bench], [(rng.randint(1, 12), rng.randint(40, 120)) for _ in range(3)]))
            sessions.append(rng.sample(rows, rng.randint(1, 3)))
        return sessions

    def get(self, user, path):
        self.client.force_authenticate(user)
        response = self.client.get(path)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def answers(self, viewer, owner):
        """Everything `viewer` gets about `owner`'s workouts, without what names the owner or a row."""
        items = [i for i in self.get(viewer, "/api/feed/")["results"] if i["user"]["id"] == owner.pk]
        shared = [self.get(viewer, f"/api/feed/workouts/{i['workout_id']}/") for i in items]
        for item, answer in zip(items, shared):
            position = {row["id"]: n for n, row in enumerate(answer["performed_exercises"])}
            for pr in item["prs"] + answer["prs"]:  # a PR Mark's row, by its place in the workout
                if pr["performed_exercise_id"] is not None:
                    pr["performed_exercise_id"] = position[pr["performed_exercise_id"]]
        for answer in items + shared:
            del answer["workout_id"], answer["user"]
            for row in answer.get("performed_exercises", []):
                del row["id"]
        return items, shared

    def test_a_friend_gets_the_same_answers_whatever_the_body_weight(self):
        # One clock for both owners, on the last session's day: that one is fresh, so its saved_at is compared too
        now = datetime(2026, 3, 1, 18, 0, tzinfo=dt_timezone.utc)
        for seed in range(6):
            with self.subTest(seed=seed), patch("django.utils.timezone.now", return_value=now):
                Workout.objects.all().delete()
                for owner in self.owners.values():
                    for week, rows in enumerate(self.random_sessions(seed)):
                        self.log(owner, date(2026, 2, 1) + timedelta(weeks=week), rows)
                light, heavy = (self.answers(self.viewer, owner) for owner in self.owners.values())
                self.assertEqual(len(light[0]), 5)
                self.assertEqual([item["saved_at"] is not None for item in light[0]], [True] + [False] * 4)
                self.assertEqual(light, heavy)

    def test_a_friends_volume_is_reps_times_logged_weight_in_lb(self):
        workout = self.log(self.owners["heavy"], date(2026, 2, 1), [
            (self.pull_up, "lb", [(10, 25), (8, 0)]), (self.bench, "kg", [(5, 100)])])
        (item,), (shared,) = self.answers(self.viewer, workout.user)
        self.assertEqual(item["total_volume"], round(250 + 500 * 2.2046226))
        self.assertEqual(shared["total_volume"], item["total_volume"])

    def test_only_body_weight_lifted_is_no_volume_for_a_friend(self):
        workout = self.log(self.owners["light"], date(2026, 2, 1), [(self.pull_up, "lb", [(10, 0), (8, 0)])])
        (item,), (shared,) = self.answers(self.viewer, workout.user)
        self.assertEqual((item["total_volume"], shared["total_volume"]), (0, 0))

    def test_owners_keep_their_own_volume(self):
        for name, owner in self.owners.items():
            workout = self.log(owner, date(2026, 2, 1), [
                (self.pull_up, "lb", [(10, 25)]), (self.push_up, "lb", [(10, 0)])])
            expected = round(10 * (self.BODY_WEIGHTS[name] + 25) + 10 * 0.7 * self.BODY_WEIGHTS[name])
            (item,), (shared,) = self.answers(owner, owner)
            self.assertEqual((item["total_volume"], shared["total_volume"], workout.total_volume), (expected,) * 3)

    def test_nobody_adds_a_row_to_someone_elses_workout_or_reads_its_body_weight_that_way(self):
        owner = self.owners["light"]
        theirs = self.log(owner, date(2026, 2, 1), [(self.pull_up, "lb", [(10, 0)])])
        row = {"exercise_id": self.pull_up.id, "sets": 1, "reps_per_set": [1], "weights_per_set": [0], "weight_unit": "lb"}
        stranger = User.objects.create_user("bwstranger", password="pw12345678")
        for user in (self.viewer, stranger):
            mine = Workout.objects.create(user=user, name="Mine", date=timezone.now())
            self.client.force_authenticate(user)
            added = self.client.post("/api/performed-exercises/", {**row, "workout": mine.id}, format="json")
            self.assertEqual(added.status_code, 201, added.content)
            url = f"/api/performed-exercises/{added.data['id']}/"
            for workout_id in (theirs.id, 999999):
                for response in (
                    self.client.post("/api/performed-exercises/", {**row, "workout": workout_id}, format="json"),
                    self.client.patch(url, {"workout": workout_id}, format="json"),
                    self.client.put(url, {**row, "workout": workout_id}, format="json"),
                ):
                    self.assertEqual(response.status_code, 400)
                    self.assertIn("does not exist", response.content.decode())
                    self.assertNotIn("120", response.content.decode())
        self.assertEqual(theirs.performed_exercises.count(), 1)

    def test_someone_elses_custom_exercise_cannot_be_logged_by_its_id(self):
        theirs = Exercise.objects.create(name="Secret lift", muscle_group="chest", is_custom=True, owner=self.owners["light"])
        mine = Workout.objects.create(user=self.viewer, name="Mine", date=timezone.now())
        self.client.force_authenticate(self.viewer)
        response = self.client.post("/api/performed-exercises/", {
            "workout": mine.id, "exercise_id": theirs.id, "sets": 1, "reps_per_set": [1], "weights_per_set": [10],
            "weight_unit": "lb"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("Secret lift", response.content.decode())

    def test_no_query_per_workout(self):
        def feed_queries():
            with CaptureQueriesContext(connection) as queries:
                self.get(self.viewer, "/api/feed/")
            return len(queries)

        rows = [(self.pull_up, "lb", [(10, 25)]), (self.bench, "lb", [(5, 100)])]
        self.log(self.owners["light"], date(2026, 2, 1), rows)
        one = feed_queries()
        for week in range(1, 5):
            for owner in self.owners.values():
                self.log(owner, date(2026, 2, 1) + timedelta(weeks=week), rows)
        self.assertGreater(one, 0)
        self.assertEqual(feed_queries(), one)


class CrewWeekAPITests(CrewTestCase):
    """The Crew Week: one shared count against a target fixed on Monday, and the Crew Streak."""

    def week(self, user):
        return self.overview(user)["crew"]["week"]

    def test_target_is_the_average_of_the_last_four_weeks_rounded_up(self):
        self.crew_since(0, self.ann, self.bob)
        for weeks_ago in (1, 2, 3, 4):
            self.train(self.ann, weeks_ago, 0, 2, 4)
        self.train(self.bob, 1, 5, 5)  # two workouts, one day: 13 days in 4 weeks
        self.train(self.bob, 5, 0, 1, 2, 3, 4, 5, 6)  # too long ago
        self.train(self.ann, 0, 0, 0, 1)

        expected = {"trained_days": 2, "target": 4, "streak": 0, "counts_you": True}
        self.assertEqual(self.week(self.ann), expected)
        self.assertEqual(self.week(self.bob), expected)

    def test_target_is_at_least_one_day_per_member(self):
        self.crew_since(0, self.ann, self.bob, self.cat)
        self.train(self.ann, 1, 0, 1, 2, 3, 4)
        self.assertEqual(self.week(self.ann)["target"], 3)

    def test_target_stays_once_the_week_has_it(self):
        crew = self.crew_since(0, self.ann)
        self.assertEqual(self.week(self.ann)["target"], 1)

        self.train(self.ann, 1, 0, 1, 2, 3, 4)
        self.join(self.ann, self.bob, crew.id)

        self.assertEqual(self.week(self.ann)["target"], 1)

    def test_a_member_who_joins_midweek_counts_from_the_next_monday(self):
        crew = self.crew_since(0, self.ann)
        self.train(self.ann, 0, 0)
        self.train(self.bob, 0, 0, 1, 2)
        self.join(self.ann, self.bob, crew.id)

        self.assertEqual(self.week(self.ann), {"trained_days": 1, "target": 1, "streak": 1, "counts_you": True})
        self.assertEqual(self.week(self.bob), {"trained_days": 1, "target": 1, "streak": 1, "counts_you": False})

        next_week = CrewService.overview(self.bob, self.monday + timedelta(days=7))["crew"]["week"]
        self.assertEqual((next_week["target"], next_week["counts_you"]), (2, True))

    def test_the_week_a_crew_starts_has_a_count_but_no_target(self):
        crew_id = self.start(self.ann)
        self.join(self.ann, self.bob, crew_id)
        self.train(self.ann, 0, 0, 1)
        self.train(self.bob, 0, 1)
        self.assertEqual(
            self.week(self.ann), {"trained_days": 3, "target": None, "streak": 0, "counts_you": False})

    def test_a_new_week_for_one_member_leaves_the_old_one_for_the_other(self):
        """Around midnight two members can be in different weeks; each week has the same numbers for both."""
        self.crew_since(1, self.ann, self.bob)
        self.train(self.ann, 1, 0, 1)
        sunday = self.monday - timedelta(days=1)

        ahead = CrewService.overview(self.ann, self.monday)["crew"]["week"]
        behind = CrewService.overview(self.bob, sunday)["crew"]["week"]

        self.assertEqual((ahead["trained_days"], ahead["target"], ahead["streak"]), (0, 2, 1))
        self.assertEqual((behind["trained_days"], behind["target"], behind["streak"]), (2, 2, 1))
        self.assertEqual(CrewService.overview(self.ann, sunday)["crew"]["week"], behind)

    def test_leaving_on_a_sunday_that_is_monday_in_utc_stays_out_of_the_next_target(self):
        from unittest.mock import patch
        self.crew_since(5, self.ann, self.bob)
        for weeks_ago in range(1, 5):
            self.train(self.ann, weeks_ago, 0)
            self.train(self.bob, weeks_ago, 0, 1, 2, 3, 4)
        monday_in_utc = datetime.combine(self.monday, datetime.min.time(), tzinfo=dt_timezone.utc) + timedelta(minutes=30)
        with patch("workouts.services.crew_service.timezone.now", return_value=monday_in_utc):
            CrewService.leave(self.bob, self.monday - timedelta(days=1))

        week = CrewService.overview(self.ann, self.monday)["crew"]["week"]
        self.assertEqual((week["target"], week["trained_days"]), (1, 0))

    def test_joining_on_sunday_does_not_enter_a_week_others_have_begun(self):
        crew = self.crew_since(1, self.ann)
        CrewService.overview(self.ann, self.monday)
        self.invite(self.ann, self.bob)
        CrewService.accept(self.bob, crew.id, self.monday - timedelta(days=1))
        self.train(self.bob, 0, 0)

        week = CrewService.overview(self.bob, self.monday)["crew"]["week"]
        self.assertEqual((week["trained_days"], week["target"], week["counts_you"]), (0, 1, False))

    def test_streak_forgives_one_miss_in_any_four_also_in_weeks_nobody_looked(self):
        self.crew_since(6, self.ann)
        for weeks_ago in (6, 5, 3, 2, 1):  # week 4 is missed, this week is still running
            self.train(self.ann, weeks_ago, 0)
        self.assertEqual(self.week(self.ann)["streak"], 5)

        self.train(self.ann, 0, 0)
        self.assertEqual(self.week(self.ann)["streak"], 6)

    def test_a_second_miss_within_four_weeks_ends_the_streak(self):
        self.crew_since(6, self.ann)
        for weeks_ago in (6, 5, 3, 1):
            self.train(self.ann, weeks_ago, 0)
        self.assertEqual(self.week(self.ann)["streak"], 1)

    def test_a_day_logged_late_still_counts_in_its_week(self):
        self.crew_since(2, self.ann)
        self.train(self.ann, 2, 0)
        self.assertEqual(self.week(self.ann)["streak"], 1)
        self.train(self.ann, 1, 6)
        self.assertEqual(self.week(self.ann)["streak"], 2)

    def weeks_before_and_after(self, go):
        """The numbers Ann sees before and after Bob goes, Bob having carried the last week and begun this one."""
        self.crew_since(1, self.ann, self.bob)
        self.train(self.bob, 1, 0, 1)
        self.train(self.bob, 0, 0)
        before = self.week(self.ann)
        self.assertEqual((before["trained_days"], before["streak"]), (1, 1))
        go()
        self.train(self.bob, 0, 1) if User.objects.filter(pk=self.bob.pk).exists() else None
        return before, self.week(self.ann)

    def test_days_of_a_member_who_left_stay_in_the_count(self):
        before, after = self.weeks_before_and_after(lambda: self.call(self.bob, "delete"))
        self.assertEqual(after, before)
        self.assertEqual(self.members(self.ann), ["ann"])

    def test_days_of_a_removed_account_stay_in_the_count(self):
        before, after = self.weeks_before_and_after(lambda: User.objects.get(pk=self.bob.pk).delete())
        self.assertEqual(after, before)
        self.assertEqual(self.members(self.ann), ["ann"])

    def test_leaving_keeps_weeks_that_nobody_had_looked_at(self):
        self.crew_since(3, self.ann, self.bob)
        for weeks_ago in (3, 2, 1):
            self.train(self.bob, weeks_ago, 0, 1, 2)
        self.call(self.bob, "delete")
        self.assertEqual(self.week(self.ann)["streak"], 3)

    def test_coming_back_does_not_count_twice(self):
        crew = self.crew_since(1, self.ann, self.bob)
        self.train(self.bob, 0, 0, 1)
        self.call(self.bob, "delete")
        self.join(self.ann, self.bob, crew.id)
        self.assertEqual(self.week(self.ann)["trained_days"], 2)
        self.assertFalse(self.week(self.bob)["counts_you"])

    def test_an_outsider_neither_sees_nor_creates_a_week(self):
        crew = self.crew_since(1, self.ann)
        self.assertIsNone(self.overview(self.bob)["crew"])
        self.invite(self.ann, self.bob)
        CrewWeek.objects.all().delete()
        self.assertNotIn("week", str(self.overview(self.bob)))  # invited is still outside
        self.assertFalse(CrewWeek.objects.filter(crew=crew).exists())

    def test_shows_only_shared_numbers_besides_the_trained_days(self):
        self.crew_since(1, self.ann, self.bob)
        data = self.overview(self.ann)["crew"]
        self.assertEqual(set(data), {"id", "name", "max_members", "week_starts_on", "week", "members", "invited",
                                     "challenge", "can_propose_for"})
        self.assertEqual(set(data["week"]), {"trained_days", "target", "streak", "counts_you"})
        for member in data["members"]:
            self.assertEqual(set(member), {"user", "trained_days", "is_friend"})

    def test_private_goals_and_breaks_change_nothing(self):
        self.crew_since(3, self.ann, self.bob)
        self.train(self.ann, 3, 0, 1)
        self.train(self.ann, 1, 0)
        before = self.week(self.bob)
        CrewWeek.objects.all().delete()
        long_ago = self.monday - timedelta(days=70)
        HabitGoal.objects.create(user=self.ann, starts_on=long_ago, days_per_week=7)
        Break.objects.create(user=self.ann, starts_on=self.monday - timedelta(days=14), weeks=2)
        self.assertEqual(self.week(self.bob), before)

    def test_queries_do_not_grow_with_weeks_or_members(self):
        def queries(user):
            with CaptureQueriesContext(connection) as first:
                self.overview(user)
            with CaptureQueriesContext(connection) as again:
                self.overview(user)
            return len(first), len(again)

        self.crew_since(1, self.ann)
        small = queries(self.ann)
        Crew.objects.all().delete()
        extras = [self.user(f"extra{i}") for i in range(6)]
        self.crew_since(30, self.ann, *extras)
        for extra in extras:
            self.train(extra, 2, 0, 1)
        self.assertEqual(queries(self.ann), small)


class CrewChallengeTestCase(CrewTestCase):
    MONDAY = date(2026, 11, 2)

    def setUp(self):
        super().setUp()
        self.befriend(self.ann, self.cat)
        self.on(0)
        self.monday = self.MONDAY
        self.crew = self.crew_since(1, self.ann, self.bob, self.cat)

    def on(self, weekday):
        """Makes it noon (UTC) of that day, counted from MONDAY."""
        self.today = self.MONDAY + timedelta(days=weekday)
        noon = datetime.combine(self.today, time(12), dt_timezone.utc)
        patcher = patch("django.utils.timezone.now", return_value=noon)
        patcher.start()
        self.addCleanup(patcher.stop)

    def propose(self, user, kind="days", amount=2, muscle_group=None, today=None):
        data = {"kind": kind, "amount": amount, "muscle_group": muscle_group}
        return self.call(user, "post", "challenges/", data, today)

    def proposed(self, user, *args, **kwargs):
        response = self.propose(user, *args, **kwargs)
        self.assertEqual(response.status_code, 201, response.data)
        return CrewChallenge.objects.latest("id").pk

    def take_part(self, user, challenge_id, today=None):
        return self.call(user, "post", f"challenges/{challenge_id}/me/", today=today)

    def step_out(self, user, challenge_id):
        return self.call(user, "delete", f"challenges/{challenge_id}/me/")

    def take_back(self, user, challenge_id):
        return self.call(user, "delete", f"challenges/{challenge_id}/")

    def hide(self, user, challenge_id):
        return self.call(user, "post", f"challenges/{challenge_id}/hide/")

    def challenge(self, user):
        return self.overview(user)["crew"]["challenge"]

    def log_sets(self, user, weekday, sets, group="legs", **exercise):
        workout = self.train(user, 0, weekday)[0]
        PerformedExercise.objects.create(
            workout=workout, sets=sets, reps_per_set=[10] * sets, weights_per_set=[100] * sets, weight_unit="lb",
            exercise=Exercise.objects.create(name="Lift", muscle_group=group, **exercise))


class CrewChallengeAPITests(CrewChallengeTestCase):
    """A Crew's challenge for one week: who may see what comes first, then when and how it changes."""

    SEEN_KEYS = {"id", "kind", "amount", "muscle_group", "starts_on", "members", "is_in", "hidden", "can_join",
                  "can_leave", "can_take_back", "progress", "your_days"}

    # --- Who sees what ---

    def test_a_member_who_is_not_in_it_sees_that_it_runs_but_no_progress(self):
        self.proposed(self.ann)
        self.train(self.ann, 0, 0, 1)
        self.train(self.cat, 0, 0)

        seen = self.challenge(self.cat)

        self.assertEqual({**seen, "id": None}, {
            "id": None, "kind": "days", "amount": 2, "muscle_group": None, "starts_on": "2026-11-02", "members": 1,
            "is_in": False, "hidden": False, "can_join": True, "can_leave": False, "can_take_back": False,
            "progress": None, "your_days": None,
        })

    def test_someone_who_left_the_challenge_sees_no_progress_any_more(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.assertIsNotNone(self.challenge(self.bob)["progress"])

        left = self.step_out(self.bob, challenge_id)

        for seen in (left.data["crew"]["challenge"], self.challenge(self.bob)):
            self.assertIsNone(seen["progress"])
            self.assertIsNone(seen["your_days"])
            self.assertFalse(seen["is_in"])
        self.assertEqual(self.challenge(self.ann)["progress"], {"done": 0, "of": 1})

    def ended(self, amount, *users):
        """Last week's challenge with `users` in it."""
        crew_id = CrewMember.objects.get(user=users[0]).crew_id
        challenge = CrewChallenge.objects.create(
            crew_id=crew_id, starts_on=self.monday - timedelta(days=7), kind="days", amount=amount)
        for user in users:
            ChallengeMember.objects.create(challenge=challenge, user=user)
        return challenge.pk

    def test_leaving_the_crew_never_tells_who_fell_short_in_an_ended_challenge(self):
        self.train(self.ann, 1, 0, 1)
        self.train(self.bob, 1, 0)
        self.ended(2, self.ann, self.bob)
        self.call(self.bob, "delete")
        self.assertEqual(CrewChallengeService.moments(self.ann), [])

    def test_a_reached_one_stays_on_its_day_when_the_last_to_make_it_leaves_the_crew(self):
        self.train(self.ann, 1, 0, 1)
        self.train(self.bob, 1, 0, 4)
        self.ended(2, self.ann, self.bob)
        before = CrewChallengeService.moments(self.ann)
        self.assertEqual(before[0]["day"], self.monday - timedelta(days=3))
        self.call(self.bob, "delete")
        self.assertEqual(CrewChallengeService.moments(self.ann), before)

    def test_an_ended_challenge_cannot_be_touched_by_its_id(self):
        old = self.ended(2, self.ann)
        now = self.proposed(self.ann)
        self.hide(self.bob, now)
        for change in (self.step_out, self.take_back, self.hide, self.take_part):
            for user in (self.ann, self.bob):
                self.assertEqual(change(user, old).status_code, 404)
        self.assertTrue(self.challenge(self.bob)["hidden"])

    def test_outsiders_get_the_same_404_for_every_challenge(self):
        challenge_id = self.proposed(self.ann)
        dan, eve = self.user("dan"), self.user("eve")
        self.crew_since(1, dan)  # in another Crew; eve in none
        self.call(self.cat, "delete")  # was in this one
        for outsider in (dan, eve, self.cat):
            for act in (self.take_part, self.step_out, self.take_back, self.hide):
                real, unknown = act(outsider, challenge_id), act(outsider, challenge_id + 999)
                self.assertEqual((real.status_code, unknown.status_code), (404, 404))
                self.assertEqual(real.data, unknown.data)
        self.assertIsNone(self.challenge(dan))
        self.assertIsNone(self.overview(eve)["crew"])
        self.assertEqual(self.propose(eve).status_code, 404)
        self.assertEqual(self.challenge(self.ann)["members"], 1)

    def test_nobody_is_named_anywhere(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.train(self.ann, 0, 0, 1)
        for viewer in (self.ann, self.bob, self.cat):
            seen = self.challenge(viewer)
            self.assertEqual(set(seen), self.SEEN_KEYS)
            for name in ("ann", "bob", "cat"):
                self.assertNotIn(name, str(dict(seen)))
        # the same answer to who didn't propose it and to who did while others are in
        answers = [self.take_back(user, challenge_id) for user in (self.ann, self.bob, self.cat)]
        self.assertEqual([answer.status_code for answer in answers], [400] * 3)
        self.assertEqual([answer.data["error"]["code"] for answer in answers], ["cannot_take_back"] * 3)
        self.assertEqual(answers[0].data, answers[1].data)

    def test_login_is_required(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post("/api/crew/challenges/").status_code, 401)
        for path in ("1/", "1/me/"):
            self.assertEqual(self.client.delete(f"/api/crew/challenges/{path}").status_code, 401)
        self.assertEqual(self.client.post("/api/crew/challenges/1/hide/").status_code, 401)

    # --- Progress ---

    def test_days_count_who_reached_them_also_before_joining(self):
        self.train(self.bob, 0, 0, 0, 1)  # two workouts on Monday are one day
        self.train(self.bob, 1, 5, 6)  # last week
        challenge_id = self.proposed(self.ann, amount=2)
        self.train(self.ann, 0, 0)
        self.train(self.cat, 0, 0, 1)  # not in it
        self.take_part(self.bob, challenge_id)

        ann, bob = self.challenge(self.ann), self.challenge(self.bob)
        self.assertEqual((ann["progress"], ann["your_days"]), ({"done": 1, "of": 2}, 1))
        self.assertEqual((bob["progress"], bob["your_days"]), ({"done": 1, "of": 2}, 2))

    def test_sets_count_together_by_main_muscle_without_cardio(self):
        challenge_id = self.proposed(self.ann, "sets", 100, "legs")
        self.take_part(self.bob, challenge_id)
        self.log_sets(self.ann, 0, 5)
        self.log_sets(self.bob, 6, 4)
        self.log_sets(self.bob, 7, 9)  # next week
        self.log_sets(self.cat, 0, 20)  # not in it
        self.log_sets(self.ann, 0, 7, group="back", secondaryMuscles=["hamstrings"])
        self.log_sets(self.ann, 0, 3, category="cardio")

        seen = self.challenge(self.bob)
        self.assertEqual((seen["progress"], seen["your_days"]), ({"done": 9, "of": 100}, None))
        self.assertEqual((seen["amount"], seen["muscle_group"]), (100, "legs"))

    def test_the_answer_takes_the_same_number_of_queries_for_any_size(self):
        for kind, amount, group in (("days", 2, None), ("sets", 10, "legs")):
            challenge_id = self.proposed(self.ann, kind, amount, group)
            self.overview(self.ann)
            with CaptureQueriesContext(connection) as alone:
                self.overview(self.ann)
            expected = len(alone)
            for user in (self.bob, self.cat):
                self.take_part(user, challenge_id)
                self.log_sets(user, 0, 3)
                self.log_sets(user, 1, 3)
            with self.assertNumQueries(expected):
                self.overview(self.ann)
            CrewChallenge.objects.all().delete()

    # --- When ---

    def test_until_wednesday_it_is_for_this_week_then_for_the_next(self):
        for weekday, starts_on in ((0, "2026-11-02"), (2, "2026-11-02"), (3, "2026-11-09"), (6, "2026-11-09")):
            self.on(weekday)
            self.assertEqual(self.overview(self.ann)["crew"]["can_propose_for"], starts_on)
            self.proposed(self.ann)
            crew = self.overview(self.bob)["crew"]
            self.assertEqual((crew["challenge"]["starts_on"], crew["can_propose_for"]), (starts_on, None))
            CrewChallenge.objects.all().delete()

    def test_the_proposers_own_date_decides(self):
        self.on(3)
        self.proposed(self.ann, today=self.MONDAY + timedelta(days=2))  # still Wednesday there
        self.assertEqual(self.challenge(self.ann)["starts_on"], "2026-11-02")
        self.assertEqual(self.propose(self.ann, today=self.MONDAY).status_code, 400)  # not today anywhere

    def test_one_per_week(self):
        self.proposed(self.ann)
        response = self.propose(self.bob, "sets", 50, "back")
        self.assertEqual((response.status_code, response.data["error"]["code"]), (400, "already_one"))

        self.on(3)  # the next week is free, and this week's stays the one shown
        self.assertEqual(self.overview(self.bob)["crew"]["can_propose_for"], "2026-11-09")
        self.proposed(self.bob)
        self.assertEqual(self.challenge(self.ann)["starts_on"], "2026-11-02")
        self.on(7)
        self.assertEqual(self.challenge(self.ann)["starts_on"], "2026-11-09")

    def test_joining_is_open_until_thursday_by_the_joiners_date(self):
        challenge_id = self.proposed(self.ann)
        self.on(3)
        self.assertEqual(self.take_part(self.bob, challenge_id).status_code, 200)
        self.on(4)
        self.assertFalse(self.challenge(self.cat)["can_join"])
        response = self.take_part(self.cat, challenge_id)
        self.assertEqual((response.status_code, response.data["error"]["code"]), (400, "too_late"))
        self.assertEqual(self.take_part(self.bob, challenge_id).status_code, 200)  # in already: no change
        self.assertEqual(self.take_part(self.cat, challenge_id, self.MONDAY + timedelta(days=3)).status_code, 200)
        self.assertEqual(self.challenge(self.ann)["members"], 3)

    def test_what_can_be_proposed(self):
        for wanted in (("days", 0), ("days", 8), ("sets", 9, "legs"), ("sets", 1001, "legs"), ("sets", 50),
                       ("sets", 50, "feet"), ("days", 3, "legs"), ("volume", 50), ("days", "many"), ("days", None)):
            self.assertEqual(self.propose(self.ann, *wanted).status_code, 400, wanted)
        self.assertFalse(CrewChallenge.objects.exists())
        for wanted in (("days", 1), ("days", 7), ("sets", 10, "core"), ("sets", 1000, "legs")):
            self.proposed(self.ann, *wanted)
            CrewChallenge.objects.all().delete()

    # --- Leaving, taking back, not now ---

    def test_taking_back_while_nobody_else_is_in(self):
        challenge_id = self.proposed(self.ann)
        mine = self.challenge(self.ann)
        self.assertEqual((mine["can_take_back"], mine["can_leave"]), (True, False))
        self.assertEqual(self.take_back(self.bob, challenge_id).status_code, 400)

        self.take_part(self.bob, challenge_id)
        mine = self.challenge(self.ann)
        self.assertEqual((mine["can_take_back"], mine["can_leave"]), (False, True))
        self.assertEqual(self.take_back(self.ann, challenge_id).status_code, 400)

        self.step_out(self.bob, challenge_id)
        crew = self.take_back(self.ann, challenge_id).data["crew"]
        self.assertEqual((crew["challenge"], crew["can_propose_for"]), (None, "2026-11-02"))

    def test_the_last_one_out_ends_it(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.step_out(self.ann, challenge_id)
        self.assertEqual(self.challenge(self.ann)["members"], 1)
        crew = self.step_out(self.bob, challenge_id).data["crew"]
        self.assertEqual((crew["challenge"], crew["can_propose_for"]), (None, "2026-11-02"))

    def test_leaving_the_crew_or_the_app_leaves_the_challenge(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.take_part(self.cat, challenge_id)
        self.train(self.bob, 0, 0, 1)

        self.call(self.bob, "delete")
        self.assertEqual(self.challenge(self.cat)["progress"], {"done": 0, "of": 2})
        self.join(self.ann, self.bob, self.crew.pk)  # back in the Crew, not in the challenge
        self.assertIsNone(self.challenge(self.bob)["progress"])

        self.ann.delete()  # who proposed it
        self.assertEqual(self.challenge(self.cat)["progress"], {"done": 0, "of": 1})
        self.cat.delete()  # the last one in it
        self.assertIsNone(self.challenge(self.bob))
        self.assertFalse(ChallengeMember.objects.exists())

    def test_not_now_hides_it_for_that_week_and_that_user(self):
        challenge_id = self.proposed(self.ann)
        for _ in range(2):
            self.assertTrue(self.hide(self.cat, challenge_id).data["crew"]["challenge"]["hidden"])
        self.assertFalse(self.challenge(self.bob)["hidden"])
        self.assertTrue(self.challenge(self.cat)["can_join"])
        self.assertFalse(self.take_part(self.cat, challenge_id).data["crew"]["challenge"]["hidden"])
        self.step_out(self.cat, challenge_id)

        self.on(7)
        self.proposed(self.ann)
        self.assertFalse(self.challenge(self.cat)["hidden"])


class ChallengeMomentAPITests(CrewChallengeTestCase):
    """The challenges that were reached, in the Feed of those in them: derived, without names or anyone's numbers."""

    def feed(self, user, page=1, friend=None):
        self.client.force_authenticate(user)
        answer = self.client.get("/api/feed/", {"page": page, **({"user": friend.id} if friend else {})})
        self.assertEqual(answer.status_code, 200)
        return answer.json()

    def moments(self, user):
        return self.feed(user)["challenge_moments"]

    def days(self, user):
        return [moment["day"] for moment in self.moments(user)]

    def day(self, weekday):
        return (self.MONDAY + timedelta(days=weekday)).isoformat()

    # --- Who sees it ---

    def test_only_those_in_it_see_it_and_nobody_is_named(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.train(self.ann, 0, 0, 1)
        self.train(self.bob, 0, 0, 2, 3)
        dan = self.user("dan")  # a friend, not in the Crew
        self.befriend(self.ann, dan)

        moment = {"starts_on": self.day(0), "day": self.day(2), "crew_name": "Early birds", "kind": "days", "amount": 2,
                  "muscle_group": None}
        self.assertEqual(self.moments(self.ann), [moment])
        self.assertEqual(self.moments(self.bob), [moment])
        self.assertEqual(self.moments(self.cat), [])  # in the Crew, not in it
        self.assertEqual(self.moments(dan), [])

    def test_leaving_the_challenge_or_the_crew_ends_seeing_it(self):
        challenge_id = self.proposed(self.ann, amount=1)
        for user in (self.bob, self.cat):
            self.take_part(user, challenge_id)
        for user in (self.ann, self.bob, self.cat):
            self.train(user, 0, 0)
        self.step_out(self.bob, challenge_id)
        self.call(self.cat, "delete")
        self.assertEqual((self.days(self.ann), self.moments(self.bob), self.moments(self.cat)), ([self.day(0)], [], []))

        self.crew_since(0, self.cat)
        self.assertEqual(self.moments(self.cat), [])  # nor from another Crew

    def test_only_on_the_first_page_of_the_whole_feed(self):
        self.assertNotIn("challenge_moments", self.feed(self.ann, page=2))
        self.assertNotIn("challenge_moments", self.feed(self.ann, friend=self.bob))

    # --- The day it was reached ---

    def test_days_are_reached_when_the_last_one_in_it_has_them(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.train(self.ann, 0, 0, 1, 5)
        self.train(self.bob, 1, 5, 6)  # last week doesn't count
        bobs = self.train(self.bob, 0, 4, 4, 3)  # saved out of order, one day twice
        self.assertEqual(self.days(self.ann), [self.day(4)])

        bobs[0].delete()
        self.assertEqual(self.days(self.ann), [self.day(4)])  # the other workout of that day is still there
        Workout.objects.filter(pk=bobs[1].pk).update(workout_day=self.MONDAY + timedelta(days=6))
        self.assertEqual(self.days(self.ann), [self.day(6)])
        bobs[1].delete()
        self.assertEqual(self.moments(self.ann), [])

    def test_sets_are_reached_on_the_day_of_the_sum(self):
        challenge_id = self.proposed(self.ann, "sets", 10, "legs")
        self.take_part(self.bob, challenge_id)
        self.log_sets(self.ann, 3, 4)
        self.log_sets(self.bob, 2, 4)
        self.log_sets(self.ann, 0, 9, group="chest")
        self.log_sets(self.bob, 1, 9, category="cardio")
        self.log_sets(self.cat, 1, 9)  # not in it
        self.assertEqual(self.moments(self.ann), [])  # 8

        self.log_sets(self.ann, 1, 2)
        moment, = self.moments(self.bob)
        self.assertEqual((moment["day"], moment["kind"], moment["amount"], moment["muscle_group"]),
                         (self.day(3), "sets", 10, "legs"))
        self.assertEqual(self.challenge(self.bob)["progress"], {"done": 10, "of": 10})
        self.log_sets(self.bob, 0, 5)  # added later, for an earlier day
        self.assertEqual(self.days(self.bob), [self.day(2)])

        self.step_out(self.bob, challenge_id)  # his sets go with him
        self.assertEqual(self.moments(self.ann), [])

    def test_someone_short_of_it_leaving_or_joining_moves_it(self):
        challenge_id = self.proposed(self.ann, amount=1)
        self.train(self.ann, 0, 0)
        self.assertEqual(self.days(self.ann), [self.day(0)])
        self.take_part(self.bob, challenge_id)
        self.assertEqual(self.moments(self.ann), [])
        self.step_out(self.bob, challenge_id)
        self.assertEqual(self.days(self.ann), [self.day(0)])

    def test_not_reached_it_keeps_its_numbers_until_sunday_and_is_gone_on_monday(self):
        challenge_id = self.proposed(self.ann)
        self.take_part(self.bob, challenge_id)
        self.train(self.ann, 0, 0, 1)
        self.train(self.bob, 0, 0)
        self.on(7)  # Monday in UTC, still Sunday for ann
        sunday = self.call(self.ann, "get", today=self.MONDAY + timedelta(days=6)).data["crew"]
        self.assertEqual((sunday["challenge"]["progress"], sunday["challenge"]["your_days"]), ({"done": 1, "of": 2}, 2))

        monday = self.overview(self.ann)["crew"]
        self.assertIsNone(monday["challenge"])
        self.assertEqual(monday["can_propose_for"], "2026-11-09")
        self.assertEqual(self.moments(self.ann), [])

    # --- How many ---

    def past_challenges(self, count):
        """One reached in each of the last `count` weeks, days and sets in turn; newest first."""
        exercise = Exercise.objects.create(name="Squat", muscle_group="legs")
        for weeks_ago in range(count):
            kind = {"kind": "sets", "muscle_group": "legs"} if weeks_ago % 2 else {"kind": "days"}
            challenge = CrewChallenge.objects.create(
                crew=self.crew, starts_on=self.MONDAY - timedelta(days=7 * weeks_ago), amount=1, **kind)
            for user in (self.ann, self.bob):
                ChallengeMember.objects.create(challenge=challenge, user=user)
                workout, = self.train(user, weeks_ago, 2)
                PerformedExercise.objects.create(
                    workout=workout, exercise=exercise, sets=1, reps_per_set=[5], weights_per_set=[100], weight_unit="lb")

    def test_at_most_twelve_newest_first(self):
        self.past_challenges(13)
        self.assertEqual(self.days(self.ann), [self.day(2 - 7 * i) for i in range(12)])

    def test_a_fixed_number_of_queries(self):
        from .services.crew_challenge_service import CrewChallengeService
        dan = self.user("dan")  # in no Crew
        with self.assertNumQueries(1):
            self.assertEqual(CrewChallengeService.moments(dan), [])
        self.past_challenges(2)
        with self.assertNumQueries(5):
            CrewChallengeService.moments(self.ann)
        CrewChallenge.objects.all().delete()
        self.past_challenges(8)
        with self.assertNumQueries(5):
            self.assertEqual(len(CrewChallengeService.moments(self.ann)), 8)


class CrewMomentAPITests(CrewTestCase):
    """Which of the Crew's days a workout was, and the weeks that reached their target: derived, and never who (ADR 0007)."""

    def target(self, crew, target, weeks_ago=0):
        return CrewWeek.objects.create(crew=crew, starts_on=self.monday - timedelta(days=7 * weeks_ago), target=target)

    def crew_day(self, user, workout):
        response = self.call(user, "get", f"workouts/{workout.id}/")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def numbers(self, *workouts):
        days = [self.crew_day(workout.user, workout) for workout in workouts]
        return [day and (day["number"], day["reached"]) for day in days]

    def feed(self, user, page=1):
        self.client.force_authenticate(user)
        return self.client.get("/api/feed/", {"page": page})

    def moments(self, user):
        return self.feed(user).json()["crew_moments"]

    def test_a_workout_is_the_crews_next_day_once_per_member_and_day(self):
        self.target(self.crew_since(0, self.ann, self.bob), 3)
        first, again = self.train(self.ann, 0, 0, 0)
        second, = self.train(self.bob, 0, 0)
        third, = self.train(self.ann, 0, 1)
        fourth, = self.train(self.bob, 0, 2)

        self.assertEqual(
            self.crew_day(self.ann, first),
            {"crew": {"name": "Early birds"}, "number": 1, "target": 3, "reached": False})
        self.assertEqual(
            self.numbers(first, again, second, third, fourth),
            [(1, False), None, (2, False), (3, True), (4, False)])
        self.assertEqual(self.overview(self.ann)["crew"]["week"]["trained_days"], 4)

        first.delete()
        self.assertEqual(self.numbers(again, third), [(1, False), (3, True)])
        again.delete()
        self.assertEqual(self.numbers(third, fourth), [(2, False), (3, True)])

    def test_days_of_a_member_who_left_still_count(self):
        self.target(self.crew_since(0, self.ann, self.bob, self.cat), 3)
        self.train(self.cat, 0, 0)
        self.train(self.bob, 0, 0)
        third, = self.train(self.ann, 0, 0)
        self.call(self.cat, "delete")
        self.assertEqual(self.numbers(third), [(3, True)])

    def test_no_number_when_the_workout_is_no_day_of_the_crews_week(self):
        alone, = self.train(self.cat, 0, 0)
        self.assertIsNone(self.crew_day(self.cat, alone))  # no crew

        crew = self.crew_since(1, self.ann)
        CrewMember.objects.create(crew=crew, user=self.bob, joined_on=self.monday)
        last_week, = self.train(self.ann, 1, 0)
        joined_midweek, = self.train(self.bob, 0, 0)
        self.assertEqual(self.numbers(last_week, joined_midweek), [None, None])

        self.start(self.cat)
        self.assertIsNone(self.crew_day(self.cat, alone))  # the week it was started has no target

    def test_number_only_for_the_users_own_workout(self):
        self.target(self.crew_since(0, self.ann, self.bob), 3)
        workout, = self.train(self.ann, 0, 0)
        for user, workout_id in ((self.bob, workout.id), (self.cat, workout.id), (self.ann, workout.id + 1)):
            self.assertEqual(self.call(user, "get", f"workouts/{workout_id}/").status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f"/api/crew/workouts/{workout.id}/").status_code, 401)

    def test_a_reached_target_is_a_moment_on_the_day_that_reached_it(self):
        self.target(self.crew_since(1, self.ann, self.bob), 3, weeks_ago=1)
        self.train(self.ann, 1, 0)
        self.train(self.bob, 1, 0)
        reaching, = self.train(self.ann, 1, 3)
        self.train(self.bob, 1, 4)
        last_monday = self.monday - timedelta(days=7)
        moment = {"starts_on": last_monday.isoformat(), "day": (last_monday + timedelta(days=3)).isoformat(),
                  "crew_name": "Early birds", "trained_days": 4, "target": 3}
        self.assertEqual(self.moments(self.ann), [moment])
        self.assertEqual(self.moments(self.bob), [moment])

        reaching.delete()
        self.assertEqual(self.moments(self.ann), [{**moment, "day": (last_monday + timedelta(days=4)).isoformat(), "trained_days": 3}])
        Workout.objects.filter(user=self.bob).first().delete()
        self.assertEqual(self.moments(self.ann), [])  # short of it: nothing at all

    def test_a_member_who_is_no_friend_sees_the_moment_but_not_who(self):
        self.target(self.crew_since(0, self.ann, self.cat), 1)
        self.train(self.ann, 0, 2)
        response = self.feed(self.cat)
        moment, = response.json()["crew_moments"]
        self.assertEqual(set(moment), {"starts_on", "day", "crew_name", "trained_days", "target"})
        self.assertEqual(response.json()["results"], [])
        self.assertNotIn('"ann"', response.content.decode())

    def test_moments_are_for_members_from_their_first_counted_week(self):
        crew = self.crew_since(1, self.ann)
        CrewMember.objects.create(crew=crew, user=self.bob, joined_on=self.monday - timedelta(days=5))
        for weeks_ago in (1, 0):
            self.target(crew, 1, weeks_ago)
            self.train(self.ann, weeks_ago, 0)
        this_monday, last_monday = self.monday.isoformat(), (self.monday - timedelta(days=7)).isoformat()
        self.assertEqual([m["starts_on"] for m in self.moments(self.ann)], [this_monday, last_monday])
        self.assertEqual([m["starts_on"] for m in self.moments(self.bob)], [this_monday])
        self.assertEqual(self.moments(self.cat), [])  # bob's friend, not in the crew

        self.call(self.bob, "delete")
        self.assertEqual(self.moments(self.bob), [])
        self.assertEqual(len(self.moments(self.ann)), 2)

    def test_a_moment_stays_when_the_member_whose_day_reached_it_leaves(self):
        self.target(self.crew_since(0, self.ann, self.bob, self.cat), 2)
        self.train(self.bob, 0, 0, 1)
        self.train(self.ann, 0, 4)
        self.train(self.cat, 0, 3)
        self.call(self.bob, "delete")  # only the count of his days is kept: the earliest day left takes the moment
        moment, = self.moments(self.ann)
        self.assertEqual(moment["day"], (self.monday + timedelta(days=3)).isoformat())
        self.assertEqual(moment["trained_days"], 4)

    def test_no_moment_without_a_target_or_a_day_to_put_it_on(self):
        crew = self.crew_since(1, self.ann, self.bob)
        self.target(crew, 0, weeks_ago=1)
        self.target(crew, 1)
        self.train(self.ann, 1, 0)
        self.train(self.bob, 0, 0)
        self.call(self.bob, "delete")  # nobody who is left has trained
        self.assertEqual(self.moments(self.ann), [])

    def test_at_most_twelve_moments_on_the_first_page_only(self):
        crew = self.crew_since(13, self.ann)
        for weeks_ago in range(13, -1, -1):
            self.target(crew, 1, weeks_ago)
            self.train(self.ann, weeks_ago, 0)
        days = [m["day"] for m in self.moments(self.ann)]
        self.assertEqual(days, [(self.monday - timedelta(days=7 * i)).isoformat() for i in range(12)])
        self.assertNotIn("crew_moments", self.feed(self.ann, page=2).json())

    def test_moments_cost_a_fixed_number_of_queries(self):
        from .services.crew_service import CrewService
        with self.assertNumQueries(1):
            CrewService.moments(self.cat)
        crew = self.crew_since(3, self.ann, self.bob, self.cat)
        for weeks_ago in (3, 2, 1, 0):
            self.target(crew, 1, weeks_ago)
            self.train(self.ann, weeks_ago, 0, 1)
        with self.assertNumQueries(4):
            CrewService.moments(self.cat)


class WorkoutContentsAPITests(APITestCase):
    """PUT /api/workouts/{id}/contents/: a saved workout's name and exercises, replaced in one step."""

    def setUp(self):
        self.user = User.objects.create_user(username='editor', password='pw')
        self.other = User.objects.create_user(username='stranger', password='pw')
        self.client.force_authenticate(self.user)
        self.bench = Exercise.objects.create(name='Bench X', muscle_group='chest', category='strength')
        self.row = Exercise.objects.create(name='Row X', muscle_group='back', category='strength')
        self.squat = Exercise.objects.create(name='Squat X', muscle_group='legs', category='strength')
        self.run = Exercise.objects.create(name='Run X', muscle_group='legs', category='cardio')
        self.pull_up = Exercise.objects.create(
            name='Pull-up X', muscle_group='back', category='strength', body_weight_share=100)

    def sets(self, exercise, weight=100, reps=(10,), **fields):
        return {'exercise_id': exercise.id, 'sets': len(reps), 'reps_per_set': list(reps),
                'weights_per_set': [weight] * len(reps), 'weight_unit': 'lb', **fields}

    def create(self, *items, **fields):
        response = self.client.post(
            '/api/workouts/', {'name': 'Chest Workout', 'performed_exercises': list(items), **fields}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return response.data

    def get(self, workout):
        return self.client.get(f"/api/workouts/{workout['id']}/").data

    def replace(self, workout, *items, **fields):
        payload = {'name': workout['name'], 'version': workout['version'], 'performed_exercises': list(items), **fields}
        return self.client.put(f"/api/workouts/{workout['id']}/contents/", payload, format='json')

    def logged(self, workout):
        return [(pe['exercise']['id'], pe['weights_per_set']) for pe in workout['performed_exercises']]

    def test_replaces_name_and_exercises_and_keeps_the_rest(self):
        saved = self.create(self.sets(self.bench), self.sets(self.row))
        before = Workout.objects.get(pk=saved['id'])
        kept = saved['performed_exercises'][0]['id']
        response = self.replace(
            saved, self.sets(self.bench, 110, (8, 8), id=kept), self.sets(self.squat, 200), name='  Push day ')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['name'], 'Push day')
        self.assertEqual(self.logged(response.data), [(self.bench.id, [110, 110]), (self.squat.id, [200])])
        self.assertEqual(response.data['performed_exercises'][0]['id'], kept)
        self.assertEqual(response.data['total_volume'], 110 * 16 + 2000)
        self.assertEqual(response.data['reached_goals'], [])
        self.assertNotEqual(response.data['version'], saved['version'])
        after = Workout.objects.get(pk=saved['id'])
        for field in ('user_id', 'date', 'workout_day', 'saved_at'):
            self.assertEqual(getattr(after, field), getattr(before, field), field)
        answer = dict(response.data)
        answer.pop('reached_goals')
        self.assertEqual(answer, self.get(saved))

    def test_reactions_and_comments_stay(self):
        saved = self.create(self.sets(self.bench))
        workout = Workout.objects.get(pk=saved['id'])
        Kudos.objects.create(user=self.other, workout=workout)
        workout.comments.create(user=self.other, text='Nice', client_id=uuid.uuid4())
        self.assertEqual(self.replace(saved, self.sets(self.squat)).status_code, 200)
        self.assertEqual(Kudos.objects.filter(workout=workout).count(), 1)
        self.assertEqual(workout.comments.count(), 1)

    def test_keeps_the_order_sent(self):
        saved = self.create(self.sets(self.bench), self.sets(self.row), self.sets(self.run, sets=0, reps_per_set=[],
                            weights_per_set=[], weight_unit=None, duration_sec=600))
        bench, row, run = saved['performed_exercises']
        cardio = {'id': run['id'], 'exercise_id': self.run.id, 'duration_sec': 900, 'distance': 2.5, 'distance_unit': 'km'}
        response = self.replace(
            saved, cardio, self.sets(self.squat), self.sets(self.row, id=row['id']), self.sets(self.bench, id=bench['id']))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([pe['exercise']['id'] for pe in response.data['performed_exercises']],
                         [self.run.id, self.squat.id, self.row.id, self.bench.id])
        first = response.data['performed_exercises'][0]
        self.assertEqual((first['duration_sec'], float(first['distance']), first['sets']), (900, 2.5, 0))
        self.assertEqual(PerformedExercise.objects.filter(workout_id=saved['id']).count(), 4)

    def test_supersets_are_replaced_and_validated(self):
        saved = self.create(self.sets(self.bench, superset_group=1), self.sets(self.row, superset_group=1))
        bench, row = saved['performed_exercises']
        alone = self.replace(saved, self.sets(self.bench, id=bench['id'], superset_group=1))
        self.assertEqual(alone.status_code, 400)
        self.assertEqual(self.get(saved), {k: v for k, v in saved.items() if k != 'reached_goals'})
        response = self.replace(saved, self.sets(self.bench, id=bench['id']),
                                self.sets(self.row, id=row['id'], superset_group=2), self.sets(self.squat, superset_group=2))
        self.assertEqual([pe['superset_group'] for pe in response.data['performed_exercises']], [None, 2, 2])

    def test_same_validation_as_creating(self):
        saved = self.create(self.sets(self.bench))
        foreign = Exercise.objects.create(name='Theirs', muscle_group='legs', is_custom=True, owner=self.other)
        for items in (
            [],
            [self.sets(self.bench, weight_unit=None)],
            [self.sets(self.bench, duration_sec=60)],
            [{'exercise_id': self.run.id}],
            [self.sets(foreign)],
        ):
            self.assertEqual(self.replace(saved, *items).status_code, 400, items)
        for name in ('', '   ', 'x' * 101, None):
            self.assertEqual(self.replace(saved, self.sets(self.bench), name=name).status_code, 400, name)
        url = f"/api/workouts/{saved['id']}/contents/"
        whole = {'name': 'A', 'version': saved['version'], 'performed_exercises': [self.sets(self.bench)]}
        for missing in whole:
            payload = {k: v for k, v in whole.items() if k != missing}
            self.assertEqual(self.client.put(url, payload, format='json').status_code, 400, missing)
        self.assertEqual(self.client.put(url, [], format='json').status_code, 400)
        self.assertEqual(self.get(saved)['version'], saved['version'])

    def test_row_ids_must_be_this_workouts(self):
        elsewhere = self.create(self.sets(self.bench))['performed_exercises'][0]['id']
        self.client.force_authenticate(self.other)
        theirs = self.create(self.sets(self.bench))['performed_exercises'][0]['id']
        self.client.force_authenticate(self.user)
        saved = self.create(self.sets(self.bench))
        own = saved['performed_exercises'][0]['id']
        answers = [self.replace(saved, self.sets(self.bench, 5, id=pk)) for pk in (elsewhere, theirs, 10 ** 9)]
        self.assertEqual([a.status_code for a in answers], [400] * 3)
        self.assertTrue(answers[0].data == answers[1].data == answers[2].data)
        twice = self.replace(saved, self.sets(self.bench, id=own), self.sets(self.bench, id=own))
        self.assertEqual(twice.status_code, 400)
        self.assertEqual(PerformedExercise.objects.get(pk=theirs).weights_per_set, [100])

    def test_only_the_owners(self):
        saved = self.create(self.sets(self.bench))
        self.client.force_authenticate(self.other)
        self.assertEqual(self.replace(saved, self.sets(self.bench)).status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.replace(saved, self.sets(self.bench)).status_code, 401)

    def test_changed_elsewhere_is_refused_with_the_newest(self):
        saved = self.create(self.sets(self.bench))
        first = self.replace(saved, self.sets(self.squat))
        # its row is gone by now: still "changed", not "unknown row"
        second = self.replace(saved, self.sets(self.bench, 120, id=saved['performed_exercises'][0]['id']))
        self.assertEqual(second.status_code, 409)
        self.assertEqual(second.data['error']['code'], 'workout_changed')
        self.assertEqual(second.data['workout'], self.get(saved))
        self.assertEqual(second.data['workout']['version'], first.data['version'])
        self.assertEqual(self.logged(self.get(saved)), [(self.squat.id, [100])])

    def test_version_follows_every_change_and_nothing_else(self):
        saved = self.create(self.sets(self.bench))
        url = f"/api/workouts/{saved['id']}/"
        self.assertEqual(self.get(saved)['version'], saved['version'])
        self.assertEqual(self.client.get('/api/workouts/').data[0]['version'], saved['version'])
        Kudos.objects.create(user=self.other, workout_id=saved['id'])
        self.assertEqual(self.get(saved)['version'], saved['version'])
        versions = {saved['version']}
        row_url = f"/api/performed-exercises/{saved['performed_exercises'][0]['id']}/"
        for change in (
            lambda: self.client.patch(url, {'name': 'Renamed'}, format='json'),
            lambda: self.client.patch(row_url, {'weights_per_set': [105]}, format='json'),
            lambda: self.client.post('/api/performed-exercises/',
                                     self.sets(self.squat, workout=saved['id']), format='json'),
            lambda: self.client.delete(row_url),
        ):
            self.assertLess(change().status_code, 300)
            versions.add(self.get(saved)['version'])
        self.assertEqual(len(versions), 5)

    def test_rename_needs_no_version(self):
        saved = self.create(self.sets(self.bench))
        url = f"/api/workouts/{saved['id']}/"
        response = self.client.patch(url, {'name': '  Push '}, format='json')
        self.assertEqual((response.status_code, response.data['name']), (200, 'Push'))
        self.assertEqual(response.data, self.get(saved))
        for name in ('', '  ', 'x' * 101):
            self.assertEqual(self.client.patch(url, {'name': name}, format='json').status_code, 400)
        self.assertEqual(self.replace(saved, self.sets(self.bench)).status_code, 409)

    def test_body_weight_used_is_kept_or_from_the_workout_day(self):
        day = timezone.now().date() - timedelta(days=10)
        when = timezone.now() - timedelta(days=10)
        BodyWeightEntry.objects.create(user=self.user, date=day, weight=180, weight_unit='lb')
        saved = self.create(self.sets(self.pull_up, 0), self.sets(self.bench), date=when.isoformat(), workout_day=str(day))
        BodyWeightEntry.objects.filter(user=self.user).update(weight=190)
        BodyWeightEntry.objects.create(user=self.user, date=day + timedelta(days=5), weight=200, weight_unit='lb')
        pull_up, bench = saved['performed_exercises']
        response = self.replace(
            saved,
            self.sets(self.bench, id=pull_up['id']),  # another exercise: none
            self.sets(self.pull_up, 0, id=bench['id'], body_weight_used=300, body_weight_used_unit='kg'),  # now this one
        )
        self.assertEqual([pe['body_weight_used'] for pe in response.data['performed_exercises']], [None, 190])
        self.assertEqual(response.data['total_volume'], 1000 + 1900)
        BodyWeightEntry.objects.filter(user=self.user, date=day).update(weight=170)
        first, second = response.data['performed_exercises']
        response = self.replace(  # kept even when moved up, next to a new one
            response.data, self.sets(self.pull_up, 25, id=second['id'], body_weight_used=1),
            self.sets(self.bench, id=first['id']), self.sets(self.pull_up, 0))
        self.assertEqual([pe['body_weight_used'] for pe in response.data['performed_exercises']], [190, None, 170])

    def test_goals_follow_the_new_numbers(self):
        def goal(exercise, weight):
            return StrengthGoal.objects.create(
                user=self.user, exercise=exercise, weight=weight, weight_unit='lb', reps=5, start_e1rm=None)
        bench, squat = goal(self.bench, 150), goal(self.squat, 300)
        saved = self.create(self.sets(self.bench, 1500))
        self.assertEqual([g['id'] for g in saved['reached_goals']], [bench.id])
        response = self.replace(saved, self.sets(self.squat, 300))
        self.assertEqual([g['id'] for g in response.data['reached_goals']], [squat.id])
        bench.refresh_from_db()
        self.assertIsNone(bench.reached_workout_id)
        self.assertIsNone(bench.reached_on)
        again = self.replace(response.data, self.sets(self.squat, 305, id=response.data['performed_exercises'][0]['id']))
        self.assertEqual(again.data['reached_goals'], [])
        squat.refresh_from_db()
        self.assertEqual(squat.reached_workout_id, saved['id'])

    def test_a_kept_cardio_row_from_before_durations_can_stay(self):
        saved = self.create(self.sets(self.bench))
        old = PerformedExercise.objects.create(
            workout_id=saved['id'], exercise=self.run, sets=1, reps_per_set=[10], weights_per_set=[0])
        as_sent = {'exercise_id': self.run.id, 'sets': 1, 'reps_per_set': [10], 'weights_per_set': [0]}
        current = self.get(saved)
        self.assertEqual(self.replace(current, as_sent).status_code, 400)
        response = self.replace(current, {**as_sent, 'id': old.id, 'duration_sec': None, 'weight_unit': None})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['performed_exercises'][0]['reps_per_set'], [10])

    def test_rows_dont_add_writes(self):
        saved = self.create(*[self.sets(self.bench, w) for w in range(8)])
        items = [self.sets(self.bench, 50, id=pe['id']) for pe in saved['performed_exercises']]
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(self.replace(saved, *items).status_code, 200)
        writes = [q for q in queries if q['sql'].startswith(('UPDATE', 'INSERT', 'DELETE'))]
        self.assertLessEqual(len(writes), 3)


class FriendPageTestCase(APITestCase):
    def setUp(self):
        from .services.friendship_service import FriendshipService
        self.Friends = FriendshipService
        self.today = datetime.now(dt_timezone.utc).date()
        self.monday = self.today - timedelta(days=self.today.weekday())
        self.me, self.noah, self.ana, self.stranger = (
            User.objects.create(username=name) for name in ("lifter", "noah", "ana", "stranger"))
        self.Friends.make_friends(self.me, self.noah)
        self.Friends.make_friends(self.noah, self.ana)  # ana doesn't know lifter
        self.client.force_authenticate(self.me)

    def train(self, user, day, **fields):
        return Workout.objects.create(user=user, date=timezone.now(), workout_day=day, **fields)

    def page(self, user_id, today=None):
        return self.client.get(f"/api/friends/{user_id}/page/", {"today": today or self.today})

    def feed(self, user_id, **params):
        return self.client.get("/api/feed/", {"user": user_id, **params})

    def crew_of(self, *users):
        crew = Crew.objects.create(name="Early birds", started_on=self.today)
        for user in users:
            CrewMember.objects.create(crew=crew, user=user, joined_on=self.today)


class FriendPagePrivacyTests(FriendPageTestCase):
    """Only a current friend has a page; everyone else answers exactly like a user who doesn't exist."""

    def assert_like_missing(self, user_id):
        for call in (self.page, self.feed):
            missing, answer = call(987654), call(user_id)
            self.assertEqual(missing.status_code, 404)
            self.assertEqual((answer.status_code, answer.content), (404, missing.content), f"{call.__name__} {user_id}")

    def test_requires_auth(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.page(self.noah.id).status_code, 401)
        self.assertEqual(self.feed(self.noah.id).status_code, 401)

    def test_stranger(self):
        self.train(self.stranger, self.today)
        self.assert_like_missing(self.stranger.id)

    def test_friend_of_a_friend(self):
        self.train(self.ana, self.today)
        self.assert_like_missing(self.ana.id)

    def test_crew_member_who_isnt_a_friend(self):
        self.crew_of(self.me, self.noah, self.ana)
        self.train(self.ana, self.today)
        self.assert_like_missing(self.ana.id)

    def test_pending_request_either_way(self):
        from .models import FriendRequest
        FriendRequest.objects.create(from_user=self.me, to_user=self.stranger)
        FriendRequest.objects.create(from_user=self.ana, to_user=self.me)
        self.assert_like_missing(self.stranger.id)
        self.assert_like_missing(self.ana.id)

    def test_yourself(self):
        self.train(self.me, self.today)
        self.assert_like_missing(self.me.id)

    def test_inactive_friend(self):
        User.objects.filter(pk=self.noah.pk).update(is_active=False)
        self.assert_like_missing(self.noah.id)

    def test_ids_out_of_range(self):
        for user_id in (0, 2**31, 2**63, 10**40):
            self.assert_like_missing(user_id)

    def test_feed_user_that_isnt_a_number(self):
        missing = self.feed(987654)
        for user in ("", "noah", "-1", "1.5"):
            answer = self.feed(user)
            self.assertEqual((answer.status_code, answer.content), (404, missing.content), user)

    def test_after_an_unfriend_for_both(self):
        self.train(self.noah, self.today)
        self.assertEqual(self.page(self.noah.id).status_code, 200)
        self.assertEqual(self.feed(self.noah.id).status_code, 200)
        self.Friends.unfriend(self.me, self.noah.id)
        self.assert_like_missing(self.noah.id)
        self.client.force_authenticate(self.noah)
        self.assert_like_missing(self.me.id)

    def test_holds_only_the_username_trained_days_and_lifts(self):
        self.train(self.noah, self.today)
        before = self.page(self.noah.id).json()
        self.assertEqual(set(before), {"user", "weeks", "lifts"})
        self.assertEqual(before["user"], {"id": self.noah.id, "username": "noah"})
        for week in before["weeks"]:
            self.assertEqual(set(week), {"starts_on", "trained_days"})
        HabitGoal.objects.create(user=self.noah, days_per_week=3, starts_on=self.monday - timedelta(days=28))
        Break.objects.create(user=self.noah, starts_on=self.monday - timedelta(days=14), weeks=1)
        BodyWeightEntry.objects.create(user=self.noah, date=self.today, weight=195, weight_unit="lb")
        self.assertEqual(self.page(self.noah.id).json(), before)

    def test_feed_items_are_the_feeds_own_without_body_weight(self):
        pull_up = Exercise.objects.create(name="Pull Up FP", muscle_group="back", body_weight_share=100)
        workout = self.train(self.noah, self.today, total_volume=2200)
        PerformedExercise.objects.create(
            workout=workout, exercise=pull_up, sets=1, reps_per_set=[10], weights_per_set=[25], weight_unit="lb",
            body_weight_used=195, body_weight_used_unit="lb")
        item = self.feed(self.noah.id).json()["results"][0]
        self.assertEqual(item, self.client.get("/api/feed/").json()["results"][0])
        self.assertEqual(item["total_volume"], 250)  # the added weight only (ADR 0008)
        self.assertFalse([key for key in item if "body" in key or "goal" in key or "streak" in key or "gender" in key])


class FriendPageAPITests(FriendPageTestCase):
    def test_four_weeks_oldest_first(self):
        days = [self.monday - timedelta(days=21), self.monday - timedelta(days=2), self.monday]
        for day in [*days, self.monday, self.monday - timedelta(days=22)]:  # twice on Monday; one day too old
            self.train(self.noah, day)
        self.train(self.me, self.monday - timedelta(days=1))
        self.assertEqual(self.page(self.noah.id).json()["weeks"], [
            {"starts_on": str(self.monday - timedelta(days=7 * ago)), "trained_days": [str(d) for d in trained]}
            for ago, trained in ((3, days[:1]), (2, []), (1, days[1:2]), (0, days[2:]))
        ])

    def test_never_trained(self):
        self.assertEqual([w["trained_days"] for w in self.page(self.noah.id).json()["weeks"]], [[], [], [], []])

    def test_today_must_be_todays_date(self):
        for today in (self.today - timedelta(days=30), self.today + timedelta(days=30), "soon"):
            self.assertEqual(self.page(self.noah.id, today=today).status_code, 400)

    def test_workouts_dont_add_queries(self):
        self.train(self.noah, self.today)
        with CaptureQueriesContext(connection) as one:
            self.page(self.noah.id)
        for ago in range(1, 20):
            self.train(self.noah, self.today - timedelta(days=ago))
        with self.assertNumQueries(len(one)):
            self.page(self.noah.id)

    def test_feed_of_one_friend_pages(self):
        self.Friends.make_friends(self.me, self.stranger)
        for _ in range(21):
            self.train(self.noah, self.today)
            self.train(self.stranger, self.today)
            self.train(self.me, self.today)
        first, second = self.feed(self.noah.id).json(), self.feed(self.noah.id, page=2).json()
        self.assertEqual((len(first["results"]), first["next"]), (20, 2))
        self.assertEqual((len(second["results"]), second["next"]), (1, None))
        self.assertEqual({item["user"]["username"] for item in first["results"] + second["results"]}, {"noah"})
        self.assertEqual(self.feed(self.noah.id, page=0).status_code, 400)

    def test_crew_moments_only_in_the_whole_feed(self):
        self.assertNotIn("crew_moments", self.feed(self.noah.id).json())
        self.assertIn("crew_moments", self.client.get("/api/feed/").json())


class FriendPageLiftsTests(FriendPageTestCase):
    """`lifts`: the catalog's strength exercises both have logged, each one's best logged set. Never body weight."""

    def setUp(self):
        super().setUp()
        self.bench = self.exercise("Lifts Bench")
        self.pull_up = self.exercise("Lifts Pull-up", body_weight_share=100)

    def exercise(self, name, **extra):
        return Exercise.objects.create(**{"name": name, "muscle_group": "chest", "category": "strength", **extra})

    def log(self, user, exercise, *sets, ago=0, unit="lb", body_weight=None):
        """`sets`: (weight, reps)."""
        return PerformedExercise.objects.create(
            workout=self.train(user, self.today - timedelta(days=ago)), exercise=exercise, sets=len(sets),
            weights_per_set=[weight for weight, _ in sets], reps_per_set=[reps for _, reps in sets], weight_unit=unit,
            body_weight_used=body_weight, body_weight_used_unit=body_weight and "lb")

    def lifts(self):
        return self.page(self.noah.id).json()["lifts"]

    def only(self):
        (lift,) = self.lifts()["items"]
        return lift["yours"], lift["theirs"]

    def best(self, weight, reps, unit="lb", added=False):
        return {"weight": weight, "reps": reps, "weight_unit": unit, "added": added}

    def test_nothing_in_common(self):
        self.log(self.me, self.bench, (135, 5))
        self.log(self.noah, self.pull_up, (0, 5), body_weight=181)
        self.assertEqual(self.lifts(), {"items": [], "more": False})

    def test_heaviest_set_as_entered_more_reps_on_a_tie(self):
        self.log(self.me, self.bench, (225, 3), (225, 5), (135, 12), ago=9)
        self.log(self.me, self.bench, (100, 1), unit="kg")  # 220.5 lb
        self.log(self.noah, self.bench, (240, 8))
        self.log(self.noah, self.bench, (110, 2), unit="kg", ago=3)  # 242.5 lb
        self.assertEqual(self.lifts(), {"more": False, "items": [{
            "exercise": {"id": self.bench.id, "name": "Lifts Bench"},
            "yours": self.best(225, 5), "theirs": self.best(110, 2, "kg")}]})

    def test_sets_without_weight_or_reps_dont_count(self):
        self.log(self.me, self.bench, (135, 5), (300, 0))
        self.log(self.noah, self.bench, (0, 12))
        self.assertEqual(self.lifts()["items"], [])
        self.log(self.noah, self.bench, (95, 5))
        self.assertEqual(self.only(), (self.best(135, 5), self.best(95, 5)))

    def test_bodyweight_most_reps_when_nobody_added(self):
        self.log(self.me, self.pull_up, (0, 8), (0, 12), body_weight=195)
        self.log(self.noah, self.pull_up, (0, 10), body_weight=181)
        self.assertEqual(self.only(), (self.best(None, 12, None), self.best(None, 10, None)))

    def test_bodyweight_most_added_when_either_added(self):
        self.log(self.me, self.pull_up, (0, 8), (0, 12), body_weight=195)
        self.log(self.noah, self.pull_up, (0, 15), (25, 5), (25, 6), body_weight=181)
        self.assertEqual(self.only(), (self.best(0, 12, added=True), self.best(25, 6, added=True)))

    def test_rows_without_body_weight_used(self):
        """Their weight may be the typed body weight: a friend's are left out, yours count for reps only."""
        self.log(self.me, self.pull_up, (195, 14))
        self.log(self.noah, self.pull_up, (181, 20))
        self.assertEqual(self.lifts()["items"], [])
        self.log(self.noah, self.pull_up, (0, 10), body_weight=181, ago=30)
        self.assertEqual(self.only(), (self.best(None, 14, None), self.best(None, 10, None)))
        self.log(self.noah, self.pull_up, (25, 5), body_weight=181, ago=30)
        self.assertEqual(self.only(), (self.best(0, 14, added=True), self.best(25, 5, added=True)))

    def test_body_weight_changes_nothing(self):
        self.log(self.me, self.pull_up, (10, 8), body_weight=195)
        theirs = self.log(self.noah, self.pull_up, (25, 5), body_weight=181)
        before = self.lifts()
        PerformedExercise.objects.filter(pk=theirs.pk).update(body_weight_used=333)
        self.assertEqual(self.lifts(), before)

    def test_custom_and_cardio_never_match(self):
        custom = self.exercise("Lifts Mine", is_custom=True, owner=self.me)
        run = self.exercise("Lifts Run", category="cardio")
        for user in (self.me, self.noah):
            self.log(user, custom, (100, 5))
            PerformedExercise.objects.create(
                workout=self.train(user, self.today), exercise=run, sets=0, reps_per_set=[], weights_per_set=[],
                duration_sec=600)
        self.assertEqual(self.lifts()["items"], [])

    def test_nobody_elses_sets(self):
        self.log(self.me, self.bench, (135, 5))
        self.log(self.ana, self.bench, (315, 5))
        self.assertEqual(self.lifts()["items"], [])

    def test_latest_day_of_either_first(self):
        row = self.exercise("Lifts Row")
        self.log(self.me, self.bench, (135, 5), ago=40)
        self.log(self.noah, self.bench, (135, 5), ago=2)
        self.log(self.me, self.pull_up, (0, 5), body_weight=195, ago=1)
        self.log(self.noah, self.pull_up, (0, 5), body_weight=181, ago=50)
        self.log(self.me, row, (135, 5), ago=3)
        self.log(self.noah, row, (135, 5), ago=3)
        self.assertEqual([lift["exercise"]["id"] for lift in self.lifts()["items"]],
                         [self.pull_up.id, self.bench.id, row.id])

    def test_at_most_twenty_and_two_queries(self):
        with CaptureQueriesContext(connection) as queries:
            self.lifts()
        without_lifts = len(queries)
        from .services.friend_page_service import FriendPageService
        for n in range(20):
            exercise = self.exercise(f"Lifts {n}")
            self.log(self.me, exercise, (100, 5), ago=n)
            self.log(self.noah, exercise, (100, 5), ago=n)
        self.assertIs(self.lifts()["more"], False)
        for user in (self.me, self.noah):
            self.log(user, self.bench, (100, 5), ago=60)
        with self.assertNumQueries(without_lifts):
            lifts = self.lifts()
        self.assertEqual((len(lifts["items"]), lifts["more"]), (20, True))
        self.assertNotIn(self.bench.id, [lift["exercise"]["id"] for lift in lifts["items"]])
        with CaptureQueriesContext(connection) as queries:
            FriendPageService.lifts(self.me, self.noah)
        self.assertLessEqual(len(queries), 2)


class IsFriendTests(FriendPageTestCase):
    """`is_friend`: whether the viewer can open that person's page."""

    def setUp(self):
        super().setUp()
        self.workout = self.train(self.noah, self.today)
        self.url = f"/api/feed/workouts/{self.workout.id}/"

    def comment(self, user):
        from .models import WorkoutComment
        WorkoutComment.objects.create(user=user, workout=self.workout, text="Nice", client_id=uuid.uuid4())

    def by_name(self, rows):
        return {row["user"]["username"]: row["is_friend"] for row in rows}

    def test_comments(self):
        for user in (self.me, self.noah, self.ana):
            self.comment(user)
        rows = self.client.get(f"{self.url}comments/").json()["comments"]
        self.assertEqual(self.by_name(rows), {"lifter": False, "noah": True, "ana": False})

    def test_own_new_comment(self):
        response = self.client.post(
            f"{self.url}comments/", {"text": "Nice", "client_id": str(uuid.uuid4())}, format="json")
        self.assertIs(response.json()["is_friend"], False)

    def test_reactions(self):
        Kudos.objects.create(user=self.ana, workout=self.workout)
        changed = self.client.put(f"{self.url}kudos/").json()
        for rows in (changed["reacted_by"], self.client.get(self.url).json()["reacted_by"]):
            self.assertEqual(self.by_name(rows), {"ana": False, "lifter": False})
        self.Friends.make_friends(self.me, self.ana)
        self.assertEqual(
            self.by_name(self.client.get(self.url).json()["reacted_by"]), {"ana": True, "lifter": False})

    def test_crew_members(self):
        self.crew_of(self.me, self.noah, self.ana)
        members = lambda: self.client.get("/api/crew/", {"today": self.today}).json()["crew"]["members"]
        self.assertEqual(self.by_name(members()), {"lifter": False, "ana": False, "noah": True})
        self.Friends.unfriend(self.me, self.noah.id)
        self.assertEqual(self.by_name(members()), {"lifter": False, "ana": False, "noah": False})

    def test_inactive_friend_has_no_page(self):
        self.comment(self.noah)
        User.objects.filter(pk=self.noah.pk).update(is_active=False)
        rows = self.client.get(f"{self.url}comments/").json()["comments"]
        self.assertEqual(self.by_name(rows), {"noah": False})

    def test_people_dont_add_queries(self):
        self.crew_of(self.me, self.noah)
        urls = (self.url, f"{self.url}comments/", f"/api/crew/?today={self.today}")
        self.comment(self.noah)
        Kudos.objects.create(user=self.ana, workout=self.workout)
        counts = []
        for url in urls:
            with CaptureQueriesContext(connection) as queries:
                self.client.get(url)
            counts.append(len(queries))
        crew = Crew.objects.get()
        for i in range(4):
            extra = User.objects.create(username=f"extra{i}")
            self.Friends.make_friends(extra, self.noah)
            self.Friends.make_friends(extra, self.me)
            self.comment(extra)
            Kudos.objects.create(user=extra, workout=self.workout)
            CrewMember.objects.create(crew=crew, user=extra, joined_on=self.today)
        for url, count in zip(urls, counts):
            with self.assertNumQueries(count):
                self.client.get(url)


class WeekRecapCrewTests(CrewTestCase):
    """The Crew's week in a recap: its count, target and Crew Streak, never who trained (ADR 0007)."""

    def recap_crew(self, user, weeks_ago=0):
        self.client.force_authenticate(user)
        monday = self.monday - timedelta(days=7 * weeks_ago)
        response = self.client.get(f"/api/recaps/{monday}/?today={self.today}")
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["crew"]

    def queries(self, user, weeks_ago=0):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        self.recap_crew(user, weeks_ago)  # the first look at a week writes its target
        with CaptureQueriesContext(connection) as captured:
            self.recap_crew(user, weeks_ago)
        return len(captured)

    def test_the_running_week_equals_the_crew_card(self):
        self.crew_since(1, self.ann, self.bob)
        self.train(self.ann, 1, 0, 2)
        self.train(self.ann, 0, 0)
        week = self.overview(self.ann)["crew"]["week"]
        self.assertEqual(self.recap_crew(self.ann), {
            "name": "Early birds", "trained_days": week["trained_days"], "target": week["target"],
            "streak": week["streak"], "reached": False})
        self.assertEqual((week["trained_days"], week["target"], week["streak"]), (1, 2, 1))

    def test_past_weeks_are_told_as_they_were(self):
        self.crew_since(2, self.ann, self.bob)
        self.train(self.ann, 2, 0, 1)
        self.train(self.bob, 2, 3)
        self.train(self.ann, 1, 4)
        self.assertEqual(self.recap_crew(self.ann, 2), {
            "name": "Early birds", "trained_days": 3, "target": 2, "streak": 1, "reached": True})
        self.assertEqual(self.recap_crew(self.ann, 1), {
            "name": "Early birds", "trained_days": 1, "target": 2, "streak": 0, "reached": False})

    def test_none_without_a_crew(self):
        self.crew_since(1, self.bob)
        self.train(self.ann, 0, 0)
        self.assertIsNone(self.recap_crew(self.ann))

    def test_none_in_a_week_the_user_did_not_count_in(self):
        crew = self.crew_since(2, self.ann)
        self.join(self.ann, self.bob, crew.id)
        self.train(self.bob, 1, 0)
        self.train(self.bob, 0, 0)
        self.assertIsNone(self.recap_crew(self.bob))
        self.assertIsNone(self.recap_crew(self.bob, 1))

    def test_none_in_a_week_before_the_crew(self):
        self.crew_since(1, self.ann)
        self.train(self.ann, 3, 0)
        self.assertIsNone(self.recap_crew(self.ann, 3))

    def test_queries_do_not_grow_with_members_or_weeks(self):
        self.crew_since(1, self.ann)
        self.crew_since(6, self.bob, self.cat, self.user("dan"))
        for user in (self.ann, self.bob, self.cat):
            self.train(user, 1, 0, 1)
            self.train(user, 0, 0)
        self.assertEqual(self.queries(self.ann), self.queries(self.bob))


class WeekRecapAPITests(HabitGoalTestCase):
    """"Now" is Sunday Dec 20, 2026; its week starts on Monday Dec 14."""

    def setUp(self):
        super().setUp()
        self.now('2026-12-20')
        self.bench = Exercise.objects.create(name='Recap Bench', muscle_group='chest', secondaryMuscles=['triceps'])
        self.run = Exercise.objects.create(name='Recap Run', muscle_group='legs', category='cardio')

    def log(self, day, *sets, exercise=None, minutes=None):
        """A workout on `day` with (reps, weight) sets of one exercise and, if given, a run."""
        rows = []
        if sets:
            rows.append({'exercise_id': (exercise or self.bench).id, 'sets': len(sets), 'weight_unit': 'lb',
                         'reps_per_set': [r for r, _ in sets], 'weights_per_set': [w for _, w in sets]})
        if minutes:
            rows.append({'exercise_id': self.run.id, 'sets': 0, 'reps_per_set': [], 'weights_per_set': [],
                         'duration_sec': minutes * 60})
        res = self.client.post('/api/workouts/', {
            'date': f'{day}T12:00:00Z', 'workout_day': day, 'performed_exercises': rows}, format='json')
        self.assertEqual(res.status_code, 201, res.content)
        return res.json()['id']

    def fetch(self, path='', today=None, status=200):
        res = self.client.get(f'/api/recaps/{path}?today={today or self.today}')
        self.assertEqual(res.status_code, status, res.content)
        return res.json()

    def recap(self, monday='2026-12-14', **kwargs):
        return self.fetch(f'{monday}/', **kwargs)

    def dismiss(self, monday, status=204):
        res = self.client.post(f'/api/recaps/{monday}/dismiss/?today={self.today}')
        self.assertEqual(res.status_code, status, res.content)

    def test_numbers_equal_progress(self):
        self.log('2026-11-30', (10, 100), (10, 100))
        self.log('2026-12-08', (5, 105.5), minutes=20)
        self.log('2026-12-14', (8, 102.5), (8, 102.5), minutes=30)
        self.log('2026-12-14', (6, 110))
        self.log('2026-12-20', (7, 101.3), minutes=12)
        days = '?start_date=2026-11-30&end_date=2026-12-20'
        volume, = self.client.get(f'/api/analytics/weekly-volume/{days}').json().values()
        frequency, = self.client.get(f'/api/analytics/weekly-frequency/{days}').json().values()
        self.assertEqual(len(volume), 3)
        for i, monday in enumerate(['2026-11-30', '2026-12-07', '2026-12-14']):
            recap = self.recap(monday)
            self.assertEqual(recap['volume']['value'], volume[i]['totalVolume'])
            self.assertEqual(recap['workouts']['value'], volume[i]['workoutCount'])
            self.assertEqual(recap['trained_days']['value'], frequency[i]['dayCount'])
        self.assertEqual(recap['sets']['value'], 4)
        self.assertEqual(recap['cardio_seconds']['value'], 42 * 60)
        self.assertEqual(recap['workout_days'], ['2026-12-14', '2026-12-20'])
        self.assertEqual(recap['trained_groups'], {'main': ['chest'], 'secondary': ['arms']})

    def test_usual_week_is_the_average_of_the_weeks_before_with_empty_ones(self):
        self.log('2026-11-23', (10, 100), (10, 100), (10, 100))
        self.log('2026-12-08', (10, 100), (10, 100), (10, 100))
        self.log('2026-12-15', (10, 100), (10, 100))
        recap = self.recap()
        self.assertEqual(recap['sets'], {'value': 2, 'usual': 2.0})
        self.assertEqual(recap['volume'], {'value': 2000, 'usual': 2000.0})
        self.assertEqual(recap['trained_days'], {'value': 1, 'usual': 0.7})

    def test_usual_looks_back_eight_weeks(self):
        self.log('2026-10-12', *[(10, 100)] * 80)
        self.log('2026-10-19', *[(10, 100)] * 8)
        self.log('2026-12-15', (10, 100))
        self.assertEqual(self.recap()['sets'], {'value': 1, 'usual': 1.0})

    def test_no_usual_without_a_whole_week_of_history_or_when_this_week_is_smaller(self):
        self.log('2026-12-09', (10, 100), (10, 100))
        self.log('2026-12-15', (10, 100))
        self.assertIsNone(self.recap()['sets']['usual'])
        self.log('2026-12-07', (10, 100), (10, 100))
        recap = self.recap()
        self.assertEqual(recap['sets'], {'value': 1, 'usual': None})
        self.assertIsNone(recap['volume']['usual'])

    def test_records_leave_out_an_estimate_next_to_a_real_best(self):
        self.log('2026-12-07', (5, 100))
        self.log('2026-12-14', (5, 105))
        last = self.log('2026-12-16', (5, 110))
        recap = self.recap()
        self.assertEqual([(r['kind'], r['value'], r['workout_id']) for r in recap['records']],
                         [('heaviest', 110, last)])
        self.assertEqual(recap['lead'], {'kind': 'record', 'record': recap['records'][0]})

    def test_an_estimate_is_a_record_when_it_is_the_only_one(self):
        self.log('2026-12-07', (5, 100))
        self.log('2026-12-14', (8, 100))
        record, = self.recap()['records']
        self.assertEqual(record['kind'], 'e1rm')
        self.assertEqual((record['set']['weight'], record['set']['reps']), (100, 8))

    def test_first_five_records_and_how_many_more(self):
        for i in range(7):
            exercise = Exercise.objects.create(name=f'Recap Lift {i}', muscle_group='back')
            self.log('2026-12-07', (5, 100), exercise=exercise)
            self.log('2026-12-15', (5, 110), exercise=exercise)
        recap = self.recap()
        self.assertEqual(len(recap['records']), 7)  # all of them: the page shows 5, then Show all
        self.assertNotIn('more_records', recap)

    def test_habit_goal_and_streak_only_when_met(self):
        self.had_goal(2)
        self.train('2026-12-01', '2026-12-02', '2026-12-08', '2026-12-14', '2026-12-15')
        recap = self.recap()
        self.assertEqual(recap['habit_goal'], {'days_per_week': 2})
        self.assertEqual(recap['streak'], {'current': self.get()['streak']['current']})
        self.assertEqual(recap['lead'], {'kind': 'habit_goal', 'days_per_week': 2, 'streak': 2})
        smaller = self.recap('2026-12-07')
        self.assertIsNone(smaller['habit_goal'])
        self.assertIsNone(smaller['streak'])
        self.assertEqual(smaller['lead'], {'kind': 'days', 'trained_days': 1})

    def test_a_break_week_says_nothing_of_the_goal(self):
        self.had_goal(1)
        Break.objects.create(user=self.user, starts_on=date(2026, 12, 14), weeks=1)
        self.train('2026-12-15')
        recap = self.recap()
        self.assertEqual((recap['habit_goal'], recap['streak']), (None, None))

    def test_strength_goal_reached_that_week(self):
        workout = Workout.objects.get(pk=self.log('2026-12-15', (5, 100)))
        for reached_on in (date(2026, 12, 15), date(2026, 12, 13)):
            StrengthGoal.objects.create(user=self.user, exercise=self.bench, weight=100, weight_unit='lb', reps=5,
                                        reached_workout=workout, reached_on=reached_on)
        recap = self.recap()
        goal, = recap['goals_reached']
        self.assertEqual((goal['exercise_name'], goal['weight'], goal['reached_on']),
                         ('Recap Bench', 100, '2026-12-15'))
        self.assertEqual(recap['lead'], {'kind': 'goal_reached', 'goal': goal})

    def test_edits_and_deletes_count(self):
        self.log('2026-12-14', (5, 100))
        second = self.log('2026-12-15', (5, 100))
        self.assertEqual(self.recap()['workouts']['value'], 2)
        self.client.delete(f'/api/workouts/{second}/')
        self.assertEqual(self.recap()['workouts']['value'], 1)

    def test_weeks_without_a_recap_are_404(self):
        self.train('2026-12-15', '2026-12-21')
        for monday in ('2026-12-07', '2026-12-21', '2026-12-15', 'nonsense'):
            self.recap(monday, status=404)

    def test_list_is_newest_first_without_empty_weeks(self):
        self.train('2026-11-30', '2026-12-14', '2026-12-14', '2026-12-16')
        self.assertEqual(self.fetch()['recaps'], [
            {'starts_on': '2026-12-14', 'finished': False, 'trained_days': 2, 'workouts': 3},
            {'starts_on': '2026-11-30', 'finished': True, 'trained_days': 1, 'workouts': 1},
        ])

    def test_list_stops_at_26(self):
        for i in range(30):
            Workout.objects.create(user=self.user, workout_day=date(2026, 12, 14) - timedelta(weeks=i))
        recaps = self.fetch()['recaps']
        self.assertEqual((len(recaps), recaps[-1]['starts_on']), (26, '2026-06-22'))

    def test_card_on_sunday_and_monday_only(self):
        self.train('2026-12-15')
        days = {'kind': 'days', 'trained_days': 1}
        self.assertEqual(self.fetch('card/'), {
            'starts_on': '2026-12-14', 'finished': False, 'lead': days, 'trained_days': 1})
        self.assertIsNone(self.fetch('card/', today='2026-12-19'))
        self.now('2026-12-21')
        self.assertEqual(self.fetch('card/'), {
            'starts_on': '2026-12-14', 'finished': True, 'lead': days, 'trained_days': 1})
        self.assertIsNone(self.fetch('card/', today='2026-12-22'))

    def test_no_card_without_a_workout_that_week(self):
        self.train('2026-12-13')
        self.assertIsNone(self.fetch('card/'))

    def test_card_stays_away_once_dismissed_until_the_next_week(self):
        self.train('2026-12-15', '2026-12-22')
        self.dismiss('2026-12-14')
        self.dismiss('2026-12-07')  # an older one doesn't bring it back
        self.assertIsNone(self.fetch('card/'))
        self.now('2026-12-21')
        self.assertIsNone(self.fetch('card/'))
        self.now('2026-12-27')
        self.assertEqual(self.fetch('card/')['starts_on'], '2026-12-21')

    def test_only_a_week_that_has_begun_can_be_dismissed(self):
        self.dismiss('2026-12-21', status=404)
        self.dismiss('2026-12-16', status=404)

    def test_today_must_be_near_the_servers_date(self):
        for path in ('', 'card/', '2026-12-14/'):
            self.fetch(path, today='2026-12-23', status=400)

    def test_another_users_workouts_never_count(self):
        other = User.objects.create_user(username='other', password='password123')
        Workout.objects.create(user=other, workout_day=date(2026, 12, 15))
        self.assertEqual(self.fetch()['recaps'], [])
        self.recap(status=404)
        self.client.force_authenticate(None)
        self.fetch(status=401)

    def test_queries_do_not_grow_with_history(self):
        def count(path):
            with CaptureQueriesContext(connection) as queries:
                self.fetch(path)
            return len(queries)

        self.had_goal(1)
        self.log('2026-12-07', (5, 100))
        self.log('2026-12-15', (5, 105), minutes=10)
        paths = ('', 'card/', '2026-12-14/')
        before = [count(path) for path in paths]
        for i in range(12):
            exercise = Exercise.objects.create(name=f'Recap More {i}', muscle_group='legs')
            for day in ('2026-10-05', '2026-11-11', '2026-12-09', '2026-12-16'):
                self.log(day, (5, 100 + i), exercise=exercise)
        self.assertEqual([count(path) for path in paths], before)


class WorkoutSummaryCardTests(APITestCase):
    """GET /api/workouts/?summary=1: what a Home workout card shows (counts, muscle groups, PR count)."""
    url = "/api/workouts/?summary=1"

    def setUp(self):
        self.user = User.objects.create_user(username="carder", password="pw")
        self.other = User.objects.create_user(username="stranger", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.row = Exercise.objects.create(name="Row", muscle_group="back")
        self.run = Exercise.objects.create(name="Run", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.user)

    def _workout(self, user, rows):
        workout = Workout.objects.create(user=user, name="W")
        for exercise, weight in rows:
            if exercise.category == "cardio":
                PerformedExercise.objects.create(workout=workout, exercise=exercise, sets=0, reps_per_set=[],
                                                 weights_per_set=[], duration_sec=600)
            else:
                PerformedExercise.objects.create(workout=workout, exercise=exercise, sets=2, reps_per_set=[5, 5],
                                                 weights_per_set=[weight, weight], weight_unit="lb")
        return workout

    def _rows(self):
        return {r["id"]: r for r in self.client.get(self.url).json()}

    def test_card_counts_muscle_groups_and_pr_count(self):
        first = self._workout(self.user, [(self.bench, 100), (self.row, 100), (self.run, 0)])
        second = self._workout(self.user, [(self.bench, 120), (self.row, 90)])

        rows = self._rows()
        self.assertEqual((rows[first.id]["exercise_count"], rows[first.id]["total_sets"]), (3, 4))
        self.assertEqual(rows[first.id]["pr_count"], 0)  # a first workout never sets a PR
        self.assertEqual(rows[second.id]["pr_count"], 2)  # bench: heaviest + est. 1RM
        self.assertEqual(rows[first.id]["muscle_groups"]["main"], ["chest", "back"])

    def test_other_users_history_never_counts(self):
        self._workout(self.other, [(self.bench, 300)])
        self._workout(self.user, [(self.bench, 100)])
        mine = self._workout(self.user, [(self.bench, 120)])

        rows = self._rows()
        self.assertEqual(set(rows), {mine.id, mine.id - 1})
        self.assertEqual(rows[mine.id]["pr_count"], 2)

    def test_query_count_does_not_grow_with_workouts(self):
        self._workout(self.user, [(self.bench, 100)])
        with CaptureQueriesContext(connection) as few:
            self.client.get(self.url)
        for weight in (110, 120, 130, 140):
            self._workout(self.user, [(self.bench, weight), (self.row, weight), (self.run, 0)])
        with CaptureQueriesContext(connection) as many:
            self.client.get(self.url)
        self.assertEqual(len(many), len(few))


class PRSetIndexTests(APITestCase):
    """noah-reqs 04: every PR names its record set (performed_exercise_id + 0-based set_index) for the PR Mark;
    cardio kinds are row-wide (set_index null); a friend's bodyweight estimate keeps its set to itself."""

    def setUp(self):
        from .services.friendship_service import FriendshipService
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.friend = User.objects.create_user(username="friend", password="pw")
        FriendshipService.make_friends(self.me, self.friend)
        self.bench = Exercise.objects.create(name="Bench S", muscle_group="chest")
        self.pullup = Exercise.objects.create(name="Pull Up S", muscle_group="back", body_weight_share=100)
        self.run = Exercise.objects.create(name="Run S", muscle_group="legs", category="cardio")
        self.client.force_authenticate(self.me)

    def workout(self, day, user=None):
        from datetime import datetime, timezone as dt_tz
        return Workout.objects.create(user=user or self.me, name="W", date=datetime(2026, 11, day, 12, tzinfo=dt_tz.utc))

    def row(self, workout, reps, weights, unit="lb", exercise=None, bw=None):
        return PerformedExercise.objects.create(
            workout=workout, exercise=exercise or self.bench, sets=len(reps), reps_per_set=list(reps),
            weights_per_set=list(weights), weight_unit=unit,
            body_weight_used=bw, body_weight_used_unit="lb" if bw is not None else None)

    def marks(self, exercise=None):
        res = self.client.get(f"/api/exercises/{(exercise or self.bench).id}/records/")
        return {(p["workout_id"], p["kind"]): (p["performed_exercise_id"], p["set_index"]) for p in res.json()["prs"]}

    def test_heaviest_and_e1rm_each_name_their_own_set(self):
        self.row(self.workout(1), [5], [100])
        w = self.workout(2)
        pe = self.row(w, [5, 8, 3], [100, 110, 120])  # e1rm 116.7, 139.3, 132
        self.assertEqual(self.marks()[(w.id, "heaviest")], (pe.id, 2))
        self.assertEqual(self.marks()[(w.id, "e1rm")], (pe.id, 1))

    def test_equal_sets_mark_the_earliest(self):
        self.row(self.workout(1), [5], [100])
        w = self.workout(2)
        first = self.row(w, [3, 3], [120, 120])
        self.row(w, [3], [120])
        self.assertEqual(self.marks()[(w.id, "heaviest")], (first.id, 0))
        self.assertEqual(self.marks()[(w.id, "e1rm")], (first.id, 0))

    def test_kg_rows_and_the_later_row_of_a_workout(self):
        self.row(self.workout(1), [5], [100])
        w = self.workout(2)
        self.row(w, [5], [100])
        kg = self.row(w, [5, 5], [40, 60], unit="kg")  # 60 kg = 132.3 lb
        self.assertEqual(self.marks()[(w.id, "heaviest")], (kg.id, 1))

    def test_bodyweight_reps_added_and_e1rm_sets(self):
        self.row(self.workout(1), [10, 5], [0, 10], exercise=self.pullup, bw=180)
        w = self.workout(2)
        pe = self.row(w, [8, 12], [25, 0], exercise=self.pullup, bw=180)  # load e1rm 259.7, 252
        marks = self.marks(self.pullup)
        self.assertEqual(marks[(w.id, "reps")], (pe.id, 1))
        self.assertEqual(marks[(w.id, "added")], (pe.id, 0))
        self.assertEqual(marks[(w.id, "e1rm")], (pe.id, 0))

    def test_legacy_bodyweight_rows_still_mark_reps(self):
        self.row(self.workout(1), [10], [0], exercise=self.pullup)
        w = self.workout(2)
        pe = self.row(w, [6, 11], [0, 0], exercise=self.pullup)
        self.assertEqual(self.marks(self.pullup), {(w.id, "reps"): (pe.id, 1)})

    def test_cardio_kinds_are_row_wide(self):
        for day, sec, km in ((1, 1800, "5.00"), (2, 2000, "6.00")):
            w = self.workout(day)
            pe = PerformedExercise.objects.create(workout=w, exercise=self.run, sets=0, reps_per_set=[],
                                                  weights_per_set=[], duration_sec=sec, distance=km, distance_unit="km")
        self.assertEqual(self.marks(self.run), {(w.id, "distance"): (pe.id, None), (w.id, "pace"): (pe.id, None)})

    def test_feed_and_friend_workout_carry_the_set_but_never_a_friends_bodyweight_estimate(self):
        self.row(self.workout(1, self.friend), [5], [100])
        self.row(self.workout(1, self.friend), [10], [0], exercise=self.pullup, bw=180)
        w = self.workout(2, self.friend)
        bench = self.row(w, [5, 5], [100, 110])
        pull = self.row(w, [8, 12], [0, 0], exercise=self.pullup, bw=180)
        expected = {(self.bench.id, "heaviest"): (bench.id, 1), (self.bench.id, "e1rm"): (bench.id, 1),
                    (self.pullup.id, "reps"): (pull.id, 1), (self.pullup.id, "e1rm"): (None, None)}
        feed = next(i for i in self.client.get("/api/feed/").data["results"] if i["workout_id"] == w.id)
        view = self.client.get(f"/api/feed/workouts/{w.id}/").data
        for prs in (feed["prs"], view["prs"]):
            self.assertEqual({(p["exercise_id"], p["kind"]): (p["performed_exercise_id"], p["set_index"])
                              for p in prs}, expected)
        self.assertNotIn("180", str(feed) + str(view))
        # The owner sees their own estimate's set
        self.client.force_authenticate(self.friend)
        own = self.client.get(f"/api/feed/workouts/{w.id}/").data["prs"]
        self.assertIn((pull.id, 1), [(p["performed_exercise_id"], p["set_index"]) for p in own if p["kind"] == "e1rm"])


class CurrentE1rmAPITests(APITestCase):
    """Records endpoint `current_e1rm`: best Est. 1RM of the 90 days up to ?today=, else the latest workout's."""

    def setUp(self):
        self.user = User.objects.create_user(username="lifter", password="pw")
        self.other = User.objects.create_user(username="other", password="pw")
        self.bench = Exercise.objects.create(name="Bench Press", muscle_group="chest")
        self.client.force_authenticate(self.user)

    def log(self, day, reps, weight, user=None, unit="lb"):
        day = date.fromisoformat(day)
        workout = Workout.objects.create(
            user=user or self.user, workout_day=day,
            date=datetime.combine(day, time(16), tzinfo=dt_timezone.utc))
        PerformedExercise.objects.create(
            workout=workout, exercise=self.bench, sets=1, reps_per_set=[reps], weights_per_set=[weight],
            weight_unit=unit)
        return workout

    def get(self, today="2026-12-22"):
        query = {} if today is None else {"today": today}
        res = self.client.get(f"/api/exercises/{self.bench.id}/records/", query)
        self.assertEqual(res.status_code, 200)
        return res.json()

    def stale(self):
        """All-time best a year ago, then lower recent sets."""
        self.old = self.log("2025-12-26", 6, 150)      # 180.0
        self.top = self.log("2026-12-01", 8, 140)      # 177.33
        self.last = self.log("2026-12-15", 8, 135)     # 171.0

    def test_recent_best_is_current_and_all_time_stays(self):
        self.stale()
        data = self.get()
        self.assertEqual(data["best_e1rm"]["value"], 180.0)
        self.assertEqual(data["best_e1rm"]["workout_id"], self.old.id)
        self.assertNotIn("basis", data["best_e1rm"])
        current = data["current_e1rm"]
        self.assertEqual(current["basis"], "recent")
        self.assertEqual(current["value"], 177.33)
        self.assertEqual(current["workout_id"], self.top.id)
        self.assertEqual(current["workout_day"], "2026-12-01")
        self.assertEqual(current["unit"], "lb")
        self.assertEqual(current["set"]["reps"], 8)
        self.assertEqual(float(current["set"]["weight"]), 140)
        self.assertEqual(set(current) - {"basis"}, set(data["best_e1rm"]))

    def test_current_equals_all_time_when_the_best_is_recent(self):
        self.log("2026-11-01", 8, 135)
        best = self.log("2026-12-10", 6, 150)
        data = self.get()
        self.assertEqual(data["current_e1rm"], {**data["best_e1rm"], "basis": "recent"})
        self.assertEqual(data["current_e1rm"]["workout_id"], best.id)

    def test_no_set_in_90_days_gives_the_latest_workouts(self):
        self.stale()
        current = self.get(today="2027-06-01")["current_e1rm"]
        self.assertEqual(current["basis"], "latest")
        self.assertEqual(current["workout_id"], self.last.id)
        self.assertEqual(current["value"], 171.0)

    def test_window_is_the_90_days_ending_today(self):
        self.log("2026-09-23", 5, 200)   # day 91 counting back from Dec 22: out
        edge = self.log("2026-09-24", 6, 150)   # day 90: in
        self.log("2026-12-24", 5, 300)   # two days after today: out
        current = self.get()["current_e1rm"]
        self.assertEqual((current["basis"], current["workout_id"]), ("recent", edge.id))

    def test_a_workout_day_one_day_after_today_counts(self):
        """The client can be a day ahead of the date the server falls back to."""
        self.log("2026-12-01", 8, 140)
        ahead = self.log("2026-12-23", 5, 300)
        current = self.get()["current_e1rm"]
        self.assertEqual((current["basis"], current["workout_id"]), ("recent", ahead.id))

    def test_equal_bests_in_the_window_keep_the_newest_workout(self):
        self.log("2026-12-01", 8, 140)
        newest = self.log("2026-12-15", 8, 140)
        current = self.get()["current_e1rm"]
        self.assertEqual((current["workout_id"], current["workout_day"]), (newest.id, "2026-12-15"))

    def test_latest_skips_workouts_without_an_eligible_set(self):
        eligible = self.log("2026-01-10", 8, 100)
        self.log("2026-02-10", 15, 80)   # over 12 reps: no Est. 1RM
        current = self.get()["current_e1rm"]
        self.assertEqual((current["basis"], current["workout_id"]), ("latest", eligible.id))

    def test_null_without_an_eligible_set(self):
        self.assertIsNone(self.get()["current_e1rm"])
        self.log("2026-12-10", 15, 80)
        data = self.get()
        self.assertIsNone(data["best_e1rm"])
        self.assertIsNone(data["current_e1rm"])

    def test_missing_or_invalid_today_means_new_york_date(self):
        self.stale()
        with patch("workouts.services.records_service.new_york_today", return_value=date(2027, 6, 1)):
            for today in (None, "", "nope", "2026-02-31", "0001-02-01", "0001-01-01", "1999-12-31",
                          "2101-01-01", "9999-12-31"):
                self.assertEqual(self.get(today=today)["current_e1rm"]["basis"], "latest", today)
            self.assertEqual(self.get(today="2026-12-22")["current_e1rm"]["basis"], "recent")

    def test_new_york_today_is_the_new_york_date(self):
        from .services.records_service import new_york_today
        with patch("django.utils.timezone.now", return_value=datetime(2026, 12, 23, 3, tzinfo=dt_timezone.utc)):
            self.assertEqual(new_york_today(), date(2026, 12, 22))

    def test_other_users_sets_never_count(self):
        self.stale()
        self.log("2026-12-20", 5, 300, user=self.other)
        data = self.get()
        self.assertEqual(data["current_e1rm"]["value"], 177.33)
        self.assertEqual(data["best_e1rm"]["value"], 180.0)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.get()["current_e1rm"]["value"], 350.0)

    def test_kg_rows_are_compared_in_lb(self):
        self.log("2026-12-01", 8, 140)
        kg = self.log("2026-12-10", 8, 70, unit="kg")   # 154.3 lb x 8
        current = self.get()["current_e1rm"]
        self.assertEqual(current["workout_id"], kg.id)
        self.assertEqual(current["set"]["weight_unit"], "kg")

    def test_query_count_does_not_grow_with_workouts(self):
        self.stale()
        with CaptureQueriesContext(connection) as few:
            self.get()
        for day in range(1, 9):
            self.log(f"2026-11-{day:02d}", 8, 100 + day)
        with CaptureQueriesContext(connection) as many:
            self.get()
        self.assertEqual(len(many), len(few))


class AreaAPITests(APITestCase):
    """/api/analytics/areas/<group>/: one muscle group's state and its Weekly Sets in 8 windows of 7 days ending today."""
    today = date(2026, 12, 16)  # a Wednesday
    def setUp(self):
        self.user = User.objects.create_user(username='group', password='password123')
        self.client.force_authenticate(self.user)
        self.squat = Exercise.objects.create(name='Group squat', muscle_group='legs', secondaryMuscles=['lower back'])
        self.deadlift = Exercise.objects.create(
            name='Group deadlift', muscle_group='back', secondaryMuscles=['hamstrings', 'glutes'])

    def log(self, days_ago, exercise, sets=3, weight=100, user=None, **fields):
        day = self.today - timedelta(days=days_ago)
        workout = Workout.objects.create(user=user or self.user, workout_day=day, name='Leg day', date=datetime(
            day.year, day.month, day.day, 18, tzinfo=dt_timezone.utc))
        PerformedExercise.objects.create(**{
            'workout': workout, 'exercise': exercise, 'sets': sets, 'reps_per_set': [5] * sets,
            'weights_per_set': [weight] * sets, 'weight_unit': 'lb', **fields})
        return workout

    def card(self, group='legs'):
        res = self.client.get('/api/analytics/muscle-balance/', {'today': self.today})
        return next(g for g in res.json()['groups'] if g['muscle_group'] == group)

    def area(self, group='legs'):
        res = self.client.get(f'/api/analytics/areas/{group}/', {'today': self.today})
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()

    def test_eight_windows_of_seven_days_oldest_first_counted_like_the_card(self):
        for days_ago, sets in ((0, 1), (2, 2), (6, 3), (55, 4), (56, 9)):  # the last: a day before the first window
            self.log(days_ago, self.squat, sets)
        self.log(8, self.deadlift, 3)  # counts half
        self.log(-1, self.squat, 7)  # after today: not counted
        area = self.area()
        self.assertEqual(set(area), {'muscle_group', 'state', 'recent_sets', 'usual_sets', 'weeks',
                                     'sessions', 'sessions_total', 'last_vs_previous', 'lifts', 'strength', 'weekly_sets'})
        self.assertEqual([week['sets'] for week in area['weeks']], [4, 0, 0, 0, 0, 0, 1.5, 6])
        self.assertEqual([week['ends_on'] for week in area['weeks']], [
            '2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09', '2026-12-16'])
        card = self.card()
        self.assertEqual(area['muscle_group'], 'legs')
        self.assertEqual((area['state'], area['recent_sets'], area['usual_sets']),
                         (card['state'], card['recent_sets'], card['usual_sets']))
        self.assertEqual(area['recent_sets'], area['weeks'][-1]['sets'])  # one time window on the page
        self.assertIsNotNone(area['usual_sets'])

    def test_without_workouts_eight_empty_weeks_and_never_trained(self):
        area = self.area('chest')
        self.assertEqual((area['state'], area['recent_sets'], area['usual_sets']), ('none', 0, None))
        self.assertEqual([week['sets'] for week in area['weeks']], [0] * 8)

    def test_only_the_own_workouts_count(self):
        other = User.objects.create_user(username='area-other', password='password123')
        self.log(1, self.squat, 6, user=other)
        area = self.area()
        self.assertEqual((area['state'], sum(week['sets'] for week in area['weeks'])), ('none', 0))

    def test_unknown_group_is_not_found_and_login_is_needed(self):
        self.assertEqual(self.client.get('/api/analytics/areas/neck/', {'today': self.today}).status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get('/api/analytics/areas/legs/', {'today': self.today}).status_code, 401)

    def test_today_is_handled_like_the_muscle_balance_endpoint(self):
        for params in ({}, {'today': 'soon'}):
            self.assertEqual(self.client.get('/api/analytics/areas/legs/', params).status_code,
                             self.client.get('/api/analytics/muscle-balance/', params).status_code, params)
        self.assertEqual(self.client.get('/api/analytics/areas/legs/', {'today': 'soon'}).status_code, 400)


class AreaSessionsAPITests(APITestCase):
    """The area endpoint's sessions: workouts with a strength exercise of the group, each with that group's volume."""
    today = AreaAPITests.today
    log = AreaAPITests.log
    area = AreaAPITests.area

    def setUp(self):
        self.user = User.objects.create_user(username='sessions', password='password123')
        self.client.force_authenticate(self.user)
        self.bench = Exercise.objects.create(name='Area bench', muscle_group='chest', secondaryMuscles=['triceps'])
        self.curl = Exercise.objects.create(name='Area curl', muscle_group='arms')
        self.deadlift = Exercise.objects.create(
            name='Area deadlift', muscle_group='back', secondaryMuscles=['hamstrings', 'glutes'])
        self.dip = Exercise.objects.create(name='Area dip', muscle_group='chest', body_weight_share=70)
        self.run = Exercise.objects.create(name='Area run', muscle_group='chest', category='cardio')

    def add(self, workout, exercise, sets=2, weight=100, **fields):
        return PerformedExercise.objects.create(**{
            'workout': workout, 'exercise': exercise, 'sets': sets, 'reps_per_set': [5] * sets,
            'weights_per_set': [weight] * sets, 'weight_unit': 'lb', **fields})

    def cardio(self, workout):
        return PerformedExercise.objects.create(
            workout=workout, exercise=self.run, sets=0, reps_per_set=[], weights_per_set=[], duration_sec=600)

    def test_no_sessions(self):
        area = self.area('chest')
        self.assertEqual((area['sessions'], area['sessions_total'], area['last_vs_previous']), ([], 0, None))

    def test_a_session_has_a_strength_exercise_of_the_group_newest_first(self):
        old = self.log(9, self.bench)
        new = self.log(2, self.bench)
        same_day = self.log(2, self.bench)
        self.log(1, self.curl)
        self.cardio(self.log(0, self.curl))  # cardio of the group never makes a session
        area = self.area('chest')
        self.assertEqual([s['workout_id'] for s in area['sessions']], [same_day.id, new.id, old.id])
        self.assertEqual(area['sessions_total'], 3)
        self.assertEqual(area['sessions'][0], {
            'workout_id': same_day.id, 'workout_day': '2026-12-14', 'name': 'Leg day', 'area_volume': 1500})

    def test_a_secondary_muscle_does_not_make_a_session(self):
        self.log(1, self.deadlift)  # back; legs only as secondary muscles
        self.assertEqual(self.area('legs')['sessions'], [])
        self.assertEqual(self.area('back')['sessions_total'], 1)

    def test_only_the_areas_rows_count_in_a_mixed_workout(self):
        workout = self.log(1, self.bench, sets=3, weight=100)  # 1500
        self.add(workout, self.bench, sets=1, weight=200)  # 1000
        self.add(workout, self.curl, sets=2, weight=30)  # 300, arms
        self.cardio(workout)
        self.assertEqual(self.area('chest')['sessions'][0]['area_volume'], 2500)
        self.assertEqual(self.area('arms')['sessions'][0]['area_volume'], 300)

    def test_kg_rows_are_converted_and_bodyweight_rows_use_the_set_load(self):
        from .models import to_lb
        workout = self.log(1, self.bench, sets=3, weight=100, weight_unit='kg')
        self.assertEqual(self.area('chest')['sessions'][0]['area_volume'], round(to_lb(1500, 'kg')))
        self.add(workout, self.dip, sets=2, weight=25, body_weight_used=200, body_weight_used_unit='lb')
        self.assertEqual(self.area('chest')['sessions'][0]['area_volume'], round(to_lb(1500, 'kg') + 10 * 165))
        legacy = self.log(0, self.dip, sets=2, weight=25)  # no Body Weight Used: logged weight only
        self.assertEqual(self.area('chest')['sessions'][0], {
            'workout_id': legacy.id, 'workout_day': '2026-12-16', 'name': 'Leg day', 'area_volume': 250})

    def test_last_against_the_one_before(self):
        self.log(5, self.bench, sets=2, weight=500)  # older ones never matter
        previous = self.log(3, self.bench, sets=2, weight=100)  # 1000
        self.add(previous, self.curl, sets=2, weight=400)  # another area's rows change nothing
        last = self.log(1, self.bench, sets=2, weight=100)
        row = last.performed_exercises.get()
        for weight, expected in ((106, ('more', 6)), (103, ('more', 3)), (102, ('same', 2)), (100, ('same', 0)),
                                 (98, ('same', 2)), (97, ('less', 3)), (92, ('less', 8)), (0, ('less', 100)),
                                 # the band is judged on the rounded percent: 2.4% reads 2 (same), 2.5% reads 3
                                 (102.4, ('same', 2)), (102.5, ('more', 3)), (97.6, ('same', 2)), (97.5, ('less', 3))):
            row.weights_per_set = [weight, weight]
            row.save()
            verdict = self.area('chest')['last_vs_previous']
            self.assertEqual(set(verdict), {'direction', 'percent'})
            self.assertEqual((verdict['direction'], verdict['percent']), expected, weight)

    def test_one_session_or_a_previous_one_without_volume_has_no_comparison(self):
        self.log(3, self.bench, sets=2, weight=0)
        self.assertIsNone(self.area('chest')['last_vs_previous'])
        self.log(1, self.bench)
        area = self.area('chest')
        self.assertEqual((area['sessions_total'], area['last_vs_previous']), (2, None))

    def test_the_workout_day_orders_and_labels_in_any_time_zone(self):
        early = self.log(3, self.bench)  # saved later on the clock, but an earlier day where the user was
        Workout.objects.filter(pk=early.pk).update(date=datetime(2026, 12, 14, 3, tzinfo=dt_timezone.utc))
        late = self.log(2, self.bench)
        Workout.objects.filter(pk=late.pk).update(date=datetime(2026, 12, 13, 22, tzinfo=dt_timezone.utc))
        for zone in ('UTC', 'Asia/Makassar', 'America/Los_Angeles'):
            with timezone.override(zone):
                sessions = self.area('chest')['sessions']
            self.assertEqual([(s['workout_id'], s['workout_day']) for s in sessions],
                             [(late.id, '2026-12-14'), (early.id, '2026-12-13')], zone)

    def test_only_the_own_sessions(self):
        other = User.objects.create_user(username='sessions-other', password='password123')
        self.log(1, self.bench, user=other)
        self.log(2, self.bench, user=other)
        area = self.area('chest')
        self.assertEqual((area['sessions'], area['sessions_total'], area['last_vs_previous']), ([], 0, None))

    def test_twenty_sessions_at_most_with_the_same_number_of_queries(self):
        for days_ago in (1, 2):
            self.add(self.log(days_ago, self.bench), self.dip)
        with CaptureQueriesContext(connection) as few:
            self.area('chest')
        for days_ago in range(3, 23):
            self.add(self.log(days_ago, self.bench), self.dip)
        with CaptureQueriesContext(connection) as many:
            area = self.area('chest')
        self.assertEqual(len(many), len(few))
        self.assertEqual((len(area['sessions']), area['sessions_total']), (20, 22))
        self.assertEqual(area['sessions'][-1]['workout_day'], '2026-11-26')


class AreaLiftsAPITests(APITestCase):
    """The area endpoint's lifts: the group's strength exercises done in the last 26 weeks, each with the best set
    of its latest session and its Lift Trend."""
    today = AreaAPITests.today
    log = AreaAPITests.log
    area = AreaAPITests.area

    def setUp(self):
        self.user = User.objects.create_user(username='lifts', password='password123')
        self.client.force_authenticate(self.user)
        self.bench = self.chest('Lifts bench')

    def chest(self, name, **fields):
        return Exercise.objects.create(**{'name': name, 'muscle_group': 'chest', **fields})

    def lifts(self, group='chest'):
        return self.area(group)['lifts']

    def trend_of(self, sessions):
        """The trend of a new chest lift logged as (days ago, weight) sessions."""
        lift = self.chest(f'Lifts trend {Exercise.objects.count()}')
        for days_ago, weight in sessions:
            self.log(days_ago, lift, weight=weight)
        return next(row for row in self.lifts() if row['exercise_id'] == lift.id)['trend']

    def test_no_lifts(self):
        self.assertEqual(self.lifts(), [])

    def test_a_lift_row(self):
        self.log(3, self.bench, weight=185)
        self.assertEqual(self.lifts(), [{
            'exercise_id': self.bench.id, 'name': 'Lifts bench', 'is_custom': False,
            'best_set': {'weight': 185.0, 'weight_unit': 'lb', 'reps': 5, 'uses_body_weight': False},
            'last_done': '2026-12-13', 'trend': 'unknown',
        }])

    def test_only_strength_exercises_of_the_group(self):
        squat = Exercise.objects.create(name='Lifts squat', muscle_group='legs')
        press = Exercise.objects.create(name='Lifts press', muscle_group='shoulders', secondaryMuscles=['chest'])
        run = self.chest('Lifts run', category='cardio')
        workout = self.log(1, self.bench)
        self.log(1, squat)
        self.log(1, press)  # chest only as a secondary muscle: not a chest lift
        PerformedExercise.objects.create(
            workout=workout, exercise=run, sets=0, reps_per_set=[], weights_per_set=[], duration_sec=600)
        self.assertEqual([row['name'] for row in self.lifts()], ['Lifts bench'])
        self.assertEqual([row['name'] for row in self.lifts('legs')], ['Lifts squat'])

    def test_done_in_the_last_26_weeks_up_to_today(self):
        inside, outside, future = self.chest('Lifts inside'), self.chest('Lifts outside'), self.chest('Lifts future')
        self.log(181, inside)
        self.log(182, outside)
        self.log(-1, future)
        self.assertEqual([row['name'] for row in self.lifts()], ['Lifts inside'])

    def test_most_recently_done_first_then_by_name(self):
        fly, dip = self.chest('Lifts fly'), self.chest('Lifts dip')
        self.log(2, fly)
        self.log(30, self.bench)
        self.log(9, self.bench)
        self.log(9, dip)
        self.log(1, self.bench, user=User.objects.create_user(username='lifts-other', password='password123'))
        self.assertEqual([(row['name'], row['last_done']) for row in self.lifts()], [
            ('Lifts fly', '2026-12-14'), ('Lifts bench', '2026-12-07'), ('Lifts dip', '2026-12-07')])

    def test_each_lift_trend(self):
        self.assertEqual(self.trend_of([(40, 100), (5, 110)]), 'rising')
        self.assertEqual(self.trend_of([(40, 100), (20, 100), (10, 100), (5, 100)]), 'stalled')
        self.assertEqual(self.trend_of([(40, 100), (10, 90), (5, 90)]), 'falling')
        self.assertEqual(self.trend_of([(40, 100), (5, 100)]), 'unknown')
        self.assertEqual(self.trend_of([(5, 100)]), 'unknown')

    def test_trend_is_old_when_last_done_8_weeks_ago_or_longer(self):
        self.assertEqual(self.trend_of([(120, 100), (55, 110)]), 'unknown')
        self.assertEqual(self.trend_of([(120, 100), (56, 110)]), 'old')
        self.assertEqual(self.trend_of([(120, 100), (57, 110)]), 'old')

    def test_best_set_of_the_latest_session_highest_load_then_reps(self):
        self.log(10, self.bench, weight=300)  # an earlier session: not looked at
        workout = self.log(2, self.bench, reps_per_set=[5, 8, 3], weights_per_set=[100, 100, 90])
        self.assertEqual(self.lifts()[0]['best_set'],
                         {'weight': 100.0, 'weight_unit': 'lb', 'reps': 8, 'uses_body_weight': False})
        PerformedExercise.objects.create(  # a second row of it in the same workout
            workout=workout, exercise=self.bench, sets=1, reps_per_set=[2], weights_per_set=[120], weight_unit='lb')
        self.assertEqual(self.lifts()[0]['best_set']['weight'], 120.0)

    def test_kg_rows_stay_as_entered(self):
        self.log(2, self.bench, weight=60, weight_unit='kg')
        self.assertEqual(self.lifts()[0]['best_set'],
                         {'weight': 60.0, 'weight_unit': 'kg', 'reps': 5, 'uses_body_weight': False})

    def test_bodyweight_rows_are_flagged_and_never_carry_the_body_weight(self):
        dip = self.chest('Lifts bw dip', body_weight_share=70)
        legacy = self.chest('Lifts legacy dip', body_weight_share=70)
        self.log(1, dip, sets=2, reps_per_set=[10, 8], weights_per_set=[0, 25],
                 body_weight_used=200, body_weight_used_unit='lb')
        self.log(2, legacy, weight=10)  # no Body Weight Used: still a Bodyweight Exercise, 10 lb added
        rows = self.lifts()
        self.assertEqual([row['best_set'] for row in rows], [
            {'weight': 25.0, 'weight_unit': 'lb', 'reps': 8, 'uses_body_weight': True},
            {'weight': 10.0, 'weight_unit': 'lb', 'reps': 5, 'uses_body_weight': True}])
        self.log(0, dip, sets=1, reps_per_set=[10], weights_per_set=[0], body_weight_used=200, body_weight_used_unit='lb')
        self.assertEqual(self.lifts()[0]['best_set'],
                         {'weight': 0.0, 'weight_unit': 'lb', 'reps': 10, 'uses_body_weight': True})

    def test_bodyweight_exercise_without_body_weight_used_is_still_flagged(self):
        """Weigh-in skipped or a legacy row, nothing added: the row reads "10 x BW", never "0 lb x 10"."""
        pushup = self.chest('Lifts pushup', body_weight_share=70)
        self.log(1, pushup, sets=1, reps_per_set=[10], weights_per_set=[0])
        self.assertEqual(self.lifts()[0]['best_set'],
                         {'weight': 0.0, 'weight_unit': 'lb', 'reps': 10, 'uses_body_weight': True})

    def test_custom_lift_and_owner_only(self):
        other = User.objects.create_user(username='lifts-stranger', password='password123')
        mine = self.chest('Lifts my press', is_custom=True, owner=self.user)
        theirs = self.chest('Lifts their press', is_custom=True, owner=other)
        self.log(1, mine)
        self.log(1, theirs, user=other)
        self.log(1, self.bench, user=other)
        self.assertEqual([(row['name'], row['is_custom']) for row in self.lifts()], [('Lifts my press', True)])

    def test_query_count_does_not_grow_with_the_lifts(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        self.log(1, self.bench)
        with CaptureQueriesContext(connection) as one:
            self.lifts()
        for i in range(4):
            lift = self.chest(f'Lifts more {i}')
            self.log(i + 2, lift)
            self.log(i + 40, lift)
        with CaptureQueriesContext(connection) as many:
            self.assertEqual(len(self.lifts()), 5)
        self.assertEqual(len(many), len(one))


class SessionGlanceAPITests(APITestCase):
    """/api/workouts/<id>/glance/: one workout against the user's earlier ones (same kind, same lifts)."""
    today = date(2026, 12, 16)

    def setUp(self):
        self.user = User.objects.create_user(username='glance', password='password123')
        self.other = User.objects.create_user(username='glance-other', password='password123')
        self.client.force_authenticate(self.user)
        self.bench = Exercise.objects.create(name='Glance bench', muscle_group='chest')
        self.fly = Exercise.objects.create(name='Glance fly', muscle_group='chest')
        self.curl = Exercise.objects.create(name='Glance curl', muscle_group='arms')
        self.run = Exercise.objects.create(name='Glance run', muscle_group='legs', category='cardio')
        self.pullup = Exercise.objects.create(name='Glance pull-up', muscle_group='back', body_weight_share=100)

    def log(self, days_ago, *rows, volume=0, user=None):
        """A workout `days_ago`; rows: (exercise, reps per set, weight[, weight unit]); the run is a cardio row."""
        day = self.today - timedelta(days=days_ago)
        workout = Workout.objects.create(user=user or self.user, workout_day=day, name='Glance', date=datetime(
            day.year, day.month, day.day, 18, tzinfo=dt_timezone.utc))
        for exercise, *facts in rows:
            if exercise.category == 'cardio':
                PerformedExercise.objects.create(workout=workout, exercise=exercise, sets=0, reps_per_set=[],
                                                 weights_per_set=[], duration_sec=600)
                continue
            reps, weight, unit = (*facts, 'lb')[:3]
            PerformedExercise.objects.create(
                workout=workout, exercise=exercise, sets=len(reps), reps_per_set=reps,
                weights_per_set=[weight] * len(reps), weight_unit=unit)
        Workout.objects.filter(pk=workout.pk).update(total_volume=volume)
        return workout

    def glance(self, workout):
        res = self.client.get(f'/api/workouts/{workout.id}/glance/', {'today': self.today})
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()

    def change(self, exercise, previous, current, peak=None):
        """The change of a lift: `peak` (an old, better session, so nothing later is a PR), `previous`, `current`."""
        if peak:
            self.log(30, (exercise, *peak))
        if previous:
            self.log(10, (exercise, *previous))
        return self.glance(self.log(3, (exercise, *current)))['lifts'][0]['change']

    def test_shape_for_the_owner(self):
        workout = self.log(1, (self.bench, [5, 5], 100), volume=1000)
        row = workout.performed_exercises.get()
        glance = self.glance(workout)
        self.assertEqual(set(glance), {'areas', 'volume', 'lifts'})
        self.assertEqual([set(area) for area in glance['areas']],
                         [{'muscle_group', 'recent_sets', 'usual_sets', 'state', 'level', 'goal'}])
        self.assertEqual(glance['volume'], {'total': 1000, 'previous_total': None, 'change_pct': None, 'series': [
            {'workout_id': workout.id, 'workout_day': '2026-12-15', 'total_volume': 1000}]})
        self.assertEqual(glance['lifts'], [{
            'performed_exercise_id': row.id, 'exercise_id': self.bench.id,
            'change': {'kind': 'new', 'by': None, 'amount': None, 'unit': None},
            'series': [{'workout_day': '2026-12-15', 'value': 116.67}]}])

    def test_another_users_and_unknown_workouts_are_not_found(self):
        theirs = self.log(1, (self.bench, [5], 100), user=self.other)
        for workout_id in (theirs.id, 999999):
            res = self.client.get(f'/api/workouts/{workout_id}/glance/', {'today': self.today})
            self.assertEqual(res.status_code, 404)

    def test_today_is_required(self):
        workout = self.log(1, (self.bench, [5], 100))
        for params in ({}, {'today': 'soon'}, {'today': '2026-02-30'}):
            self.assertEqual(self.client.get(f'/api/workouts/{workout.id}/glance/', params).status_code, 400, params)

    def test_areas_are_the_area_pages_numbers_in_page_order(self):
        for days_ago in (40, 30, 20, 9):
            self.log(days_ago, (self.bench, [5, 5, 5], 100))
        workout = self.log(2, (self.curl, [8, 8], 30), (self.bench, [5, 5, 5, 5], 100))
        areas = self.glance(workout)['areas']
        self.assertEqual([area['muscle_group'] for area in areas], ['chest', 'arms'])
        for area in areas:
            page = self.client.get(f"/api/analytics/areas/{area['muscle_group']}/", {'today': self.today}).json()
            for key in ('muscle_group', 'recent_sets', 'usual_sets', 'state'):
                self.assertEqual(area[key], page[key], key)
        self.assertEqual(areas[0]['recent_sets'], 4)
        self.assertIsNotNone(areas[0]['usual_sets'])

    def areas_card(self):
        res = self.client.get('/api/analytics/muscle-balance/', {'today': self.today})
        return {group['muscle_group']: group for group in res.json()['groups']}

    def test_areas_have_the_set_goals_of_the_areas_card(self):
        from workouts.services.set_goal_service import SetGoalService
        workout = self.log(2, (self.bench, [5] * 4, 100), (self.curl, [8, 8], 30), (self.pullup, [5], 0))
        SetGoalService.set_level(self.user, 'chest', 'focus')
        SetGoalService.set_level(self.user, 'arms', 'off')
        SetGoalService.set_level(self.other, 'back', 'focus')
        areas = {area['muscle_group']: area for area in self.glance(workout)['areas']}
        self.assertEqual({group: (area['level'], area['goal']) for group, area in areas.items()},
                         {'chest': ('focus', 14), 'arms': ('off', None), 'back': ('normal', 10)})
        card = self.areas_card()
        for group, area in areas.items():
            self.assertEqual(area, {key: card[group][key] for key in area})

    def test_areas_suggest_and_store_set_goals_as_the_areas_card_does(self):
        from unittest import mock
        from workouts.models import SetGoal
        for days_ago in (48, 40, 30, 20, 9):
            self.log(days_ago, (self.bench, [5] * 6, 100))
        workout = self.log(2, (self.bench, [5] * 6, 100))
        with mock.patch('workouts.services.set_goal_service.is_today_somewhere', return_value=True):
            area = self.glance(workout)['areas'][0]
            self.assertEqual((area['level'], area['goal']), ('maintain', 6))
            self.assertEqual(SetGoal.objects.filter(user=self.user, suggested=True).count(), 6)
            card = self.areas_card()['chest']
            self.assertEqual(area, {key: card[key] for key in area})
            with CaptureQueriesContext(connection) as short:
                self.glance(workout)
            for days_ago in range(10, 40):
                self.log(days_ago, (self.bench, [5], 100), (self.curl, [8], 30))
            with CaptureQueriesContext(connection) as long:
                self.glance(workout)
        self.assertEqual(len(long), len(short))

    def test_volume_against_the_latest_same_kind_workout_before(self):
        chest = [self.log(90 - 10 * i, (self.bench, [5], 100), volume=100 * (i + 1)) for i in range(8)]  # 100..800
        self.log(25, (self.bench, [5], 100), (self.curl, [5], 30), volume=9999)  # chest + arms: another kind
        self.log(25, (self.bench, [5], 100), volume=7777, user=self.other)
        self.log(5, (self.bench, [5], 100), volume=5000)  # later: never counts
        volume = self.glance(chest[-1])['volume']
        self.assertEqual((volume['total'], volume['previous_total'], volume['change_pct']), (800, 700, 14))
        self.assertEqual([point['total_volume'] for point in volume['series']], [300, 400, 500, 600, 700, 800])
        self.assertEqual([point['workout_id'] for point in volume['series']], [w.id for w in chest[2:]])
        self.assertEqual(volume['series'][-1]['workout_day'], '2026-11-26')
        first = self.glance(chest[0])['volume']
        self.assertEqual((first['previous_total'], first['change_pct'], len(first['series'])), (None, None, 1))

    def test_volume_change_is_null_after_a_workout_without_volume_and_can_be_negative(self):
        self.log(20, (self.pullup, [8], 0), volume=0)
        second = self.log(10, (self.pullup, [8], 25), volume=200)
        third = self.log(5, (self.pullup, [8], 20), volume=160)
        volume = self.glance(second)['volume']
        self.assertEqual((volume['previous_total'], volume['change_pct']), (0, None))
        self.assertEqual(self.glance(third)['volume']['change_pct'], -20)

    def test_same_day_workouts_are_ordered_by_id(self):
        first = self.log(3, (self.bench, [5], 100), volume=100)
        second = self.log(3, (self.bench, [5], 100), volume=150)
        self.assertEqual(self.glance(first)['volume']['previous_total'], None)
        self.assertEqual(self.glance(second)['volume']['previous_total'], 100)

    def test_lift_new_without_an_earlier_session(self):
        self.assertEqual(self.change(self.bench, None, ([5], 100)),
                         {'kind': 'new', 'by': None, 'amount': None, 'unit': None})

    def test_lift_best_when_the_workout_holds_a_pr(self):
        self.assertEqual(self.change(self.bench, ([5], 100), ([5], 105)),
                         {'kind': 'best', 'by': 'weight', 'amount': 5, 'unit': 'lb'})

    def test_lift_same_weight_changes_by_reps(self):
        peak = ([10], 300)
        self.assertEqual(self.change(self.bench, ([5], 100), ([8], 100), peak),
                         {'kind': 'up', 'by': 'reps', 'amount': 3, 'unit': 'reps'})
        self.assertEqual(self.change(self.fly, ([8], 100), ([6], 100), peak),
                         {'kind': 'lower', 'by': 'reps', 'amount': -2, 'unit': 'reps'})

    def test_lift_same_reps_changes_by_weight_in_the_rows_unit(self):
        change = self.change(self.bench, ([5], 220), ([5], 102.5, 'kg'), ([10], 300))
        self.assertEqual(change, {'kind': 'up', 'by': 'weight', 'amount': 2.7, 'unit': 'kg'})  # 220 lb = 99.8 kg

    def test_lift_otherwise_changes_by_est_1rm_percent(self):
        peak = ([10], 300)
        self.assertEqual(self.change(self.bench, ([5], 100), ([4], 110), peak),  # 116.67 -> 124.67
                         {'kind': 'up', 'by': 'pct', 'amount': 7, 'unit': None})
        self.assertEqual(self.change(self.fly, ([4], 110), ([5], 100), peak),
                         {'kind': 'lower', 'by': 'pct', 'amount': -6, 'unit': None})

    def test_lift_within_one_percent_or_unchanged_is_same(self):
        same = {'kind': 'same', 'by': None, 'amount': None, 'unit': None}
        peak = ([10], 300)
        self.assertEqual(self.change(self.bench, ([6], 100), ([5], 103), peak), same)  # 120 -> 120.17
        self.assertEqual(self.change(self.fly, ([5, 5], 100), ([5], 100), peak), same)

    def test_lift_without_est_1rm_compares_weight(self):
        change = self.change(self.bench, ([15], 100), ([14], 110), ([10], 300))
        self.assertEqual(change, {'kind': 'up', 'by': 'weight', 'amount': 10, 'unit': 'lb'})

    def test_bodyweight_lift_compares_reps_and_added_weight(self):
        self.assertEqual(self.change(self.pullup, ([8], 0), ([10], 0), ([20], 0)),
                         {'kind': 'up', 'by': 'reps', 'amount': 2, 'unit': 'reps'})
        self.assertEqual(self.glance(self.log(1, (self.pullup, [22], 0)))['lifts'][0]['change']['kind'], 'best')

    def test_lift_series_ends_with_this_workout_and_holds_six_sessions(self):
        workouts = [self.log(70 - 10 * i, (self.bench, [5], 100 + 10 * i)) for i in range(7)]  # 100..160
        self.log(2, (self.bench, [5], 500))  # later
        series = self.glance(workouts[-1])['lifts'][0]['series']
        self.assertEqual([point['value'] for point in series], [128.33, 140, 151.67, 163.33, 175, 186.67])
        self.assertEqual(series[-1]['workout_day'], '2026-12-06')
        self.assertEqual(series[0]['workout_day'], '2026-10-17')

    def test_lift_series_uses_one_kind_of_value(self):
        self.log(20, (self.bench, [15], 100), (self.fly, [5], 50))
        workout = self.log(10, (self.bench, [15], 110), (self.fly, [15], 50))
        bench, fly = self.glance(workout)['lifts']
        self.assertEqual([point['value'] for point in bench['series']], [100, 110])  # no Est. 1RM: weights
        self.assertEqual([point['value'] for point in fly['series']], [5, 15])  # same weight: reps

    def test_cardio_rows_are_no_lifts_and_a_cardio_workout_has_nothing_to_compare(self):
        mixed = self.log(10, (self.run,), (self.bench, [5], 100), volume=500)
        glance = self.glance(mixed)
        self.assertEqual([lift['exercise_id'] for lift in glance['lifts']], [self.bench.id])
        self.assertEqual([area['muscle_group'] for area in glance['areas']], ['chest'])
        self.log(8, (self.run,))
        cardio = self.glance(self.log(5, (self.run,)))
        self.assertEqual((cardio['areas'], cardio['lifts']), ([], []))
        self.assertEqual(cardio['volume'], {'total': 0, 'previous_total': None, 'change_pct': None, 'series': []})

    def test_later_workouts_never_change_an_older_answer(self):
        self.log(40, (self.bench, [5], 100), (self.curl, [8], 30), volume=900)
        workout = self.log(30, (self.bench, [5], 105), (self.curl, [8], 30), volume=1000)
        before = self.glance(workout)
        self.log(20, (self.bench, [5], 200), (self.curl, [12], 60), volume=4000)
        self.log(10, (self.bench, [3], 250), (self.curl, [12], 60), volume=5000)
        after = self.glance(workout)
        self.assertEqual((after['volume'], after['lifts']), (before['volume'], before['lifts']))

    def test_query_count_does_not_grow_with_history(self):
        self.log(40, (self.bench, [5], 100), (self.curl, [8], 30))
        workout = self.log(1, (self.bench, [5], 105), (self.curl, [8], 30), (self.fly, [8], 40))

        def queries():
            with CaptureQueriesContext(connection) as captured:
                self.glance(workout)
            return len(captured)

        few = queries()
        for days_ago in range(41, 71):
            self.log(days_ago, (self.bench, [5], 100), (self.curl, [8], 30), (self.fly, [8], 40))
        self.assertEqual(queries(), few)
        self.assertLessEqual(few, 12)

    def test_lifts_never_count_another_users_sessions(self):
        self.log(20, (self.bench, [5], 300), user=self.other)
        self.log(10, (self.bench, [5], 250), user=self.other)
        lift = self.glance(self.log(3, (self.bench, [5], 100)))['lifts'][0]
        self.assertEqual(lift['change'], {'kind': 'new', 'by': None, 'amount': None, 'unit': None})
        self.assertEqual(lift['series'], [{'workout_day': '2026-12-13', 'value': 116.67}])

    def test_volume_ignores_a_muscle_group_outside_the_six(self):
        neck = Exercise.objects.create(name='Glance neck', muscle_group='neck')
        self.log(30, (self.bench, [5], 100), volume=100)
        before = self.log(20, (self.bench, [5], 100), volume=200)
        workout = self.log(3, (self.bench, [5], 100), (neck, [5], 20), volume=900)
        volume = self.glance(workout)['volume']
        self.assertEqual([point['workout_id'] for point in volume['series']][-2:], [before.id, workout.id])
        self.assertEqual((volume['previous_total'], volume['change_pct']), (200, 350))

from datetime import date, datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch

from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from .models import Exercise, Kudos, PerformedExercise, Workout, fallback_workout_day
from .services.friendship_service import FriendshipService


class StoriesAPITests(APITestCase):
    """GET /api/feed/stories/: the friends row and what each story plays (social-feed 04)."""

    NOW = datetime(2026, 12, 16, 18, 0, tzinfo=dt_timezone.utc)

    def setUp(self):
        clock = patch("django.utils.timezone.now", return_value=self.NOW)
        clock.start()
        self.addCleanup(clock.stop)
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = self.friend("noah")
        self.client.force_authenticate(self.me)

    def friend(self, name):
        person = User.objects.create_user(username=name, password="pw")
        FriendshipService.make_friends(self.me, person)
        return person

    def train(self, user, hours_ago=1, day=None, date_=None):
        """A workout saved that long ago, by default on the day it was saved."""
        saved = self.NOW - timedelta(hours=hours_ago)
        workout = Workout.objects.create(
            user=user, name="W", date=date_ or saved, workout_day=day or fallback_workout_day(saved))
        Workout.objects.filter(pk=workout.pk).update(saved_at=saved)
        return workout

    def log(self, workout, exercise, reps, weight, **fields):
        return PerformedExercise.objects.create(
            workout=workout, exercise=exercise, sets=1, reps_per_set=[reps], weights_per_set=[weight],
            weight_unit="lb", **fields)

    def people(self):
        res = self.client.get("/api/feed/stories/")
        self.assertEqual(res.status_code, 200)
        return res.json()["people"]

    def names(self):
        return [p["user"]["username"] for p in self.people()]

    def story(self, user):
        return next(p for p in self.people() if p["user"]["id"] == user.id)

    def ids(self, user):
        return [i["workout_id"] for i in self.story(user)["items"]]

    def test_login_needed(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/feed/stories/").status_code, 401)

    def test_the_viewer_without_workouts_or_friends_is_still_there(self):
        FriendshipService.unfriend(self.me, self.noah.id)
        self.assertEqual(self.people(), [{
            "user": {"id": self.me.id, "username": "lifter"},
            "is_self": True, "latest_id": None, "latest_day": None, "items": [],
        }])

    def test_order_self_then_fresh_newest_first_then_latest_day_then_never(self):
        for name, hours in [("fresh_old", 20), ("fresh_new", 2)]:
            self.train(self.friend(name), hours)
        for name, days in [("long_ago", 30), ("lately", 3)]:
            self.train(self.friend(name), days * 24)
        people = self.people()
        self.assertEqual([p["user"]["username"] for p in people],
                         ["lifter", "fresh_new", "fresh_old", "lately", "long_ago", "noah"])
        self.assertEqual([p["is_self"] for p in people], [True] + [False] * 5)
        self.assertEqual([p["latest_day"] for p in people],
                         [None, "2026-12-16", "2026-12-15", "2026-12-13", "2026-11-16", None])

    def test_fresh_until_24_hours_after_saving(self):
        almost = self.train(self.noah, 23.99)
        self.train(self.me, 24)
        self.assertEqual(self.ids(self.noah), [almost.id])
        mine = self.story(self.me)
        self.assertEqual((mine["items"], mine["latest_id"], mine["latest_day"]), ([], None, "2026-12-15"))

    def test_logged_late_is_no_story_but_counts_as_latest_day(self):
        self.train(self.noah, 1, day=date(2026, 12, 14))
        story = self.story(self.noah)
        self.assertEqual((story["items"], story["latest_id"], story["latest_day"]), ([], None, "2026-12-14"))
        yesterday = self.train(self.noah, 1, day=date(2026, 12, 15))
        self.assertEqual(self.ids(self.noah), [yesterday.id])

    def test_late_is_judged_by_the_day_it_was_saved_also_across_time_zones(self):
        # 03:00 UTC: still Dec 15 in New York, already Dec 16 in Asia
        behind = self.train(self.noah, 15, day=date(2026, 12, 14))
        ahead = self.train(self.noah, 15, day=date(2026, 12, 16))
        self.assertEqual(self.ids(self.noah), [behind.id, ahead.id])

    def test_several_a_day_oldest_first_by_when_they_were_saved(self):
        first = self.train(self.noah, 5)
        # Saved last though done before the other: it must turn the ring green again
        last = self.train(self.noah, 1, date_=self.NOW - timedelta(hours=9))
        story = self.story(self.noah)
        self.assertEqual([i["workout_id"] for i in story["items"]], [first.id, last.id])
        self.assertEqual(story["latest_id"], last.id)

    def test_the_newest_five_of_a_person(self):
        workouts = [self.train(self.noah, hours) for hours in range(7, 0, -1)]
        self.assertEqual(self.ids(self.noah), [w.id for w in workouts[2:]])

    def test_fifty_people_at_most_the_viewer_included(self):
        for n in range(51):
            self.friend(f"p{n}")
        self.train(self.noah)
        names = self.names()
        self.assertEqual((len(names), names[:2]), (50, ["lifter", "noah"]))

    def test_nobody_but_friends(self):
        stranger = User.objects.create_user(username="stranger", password="pw")
        inactive, former = self.friend("inactive"), self.friend("former")
        for user in (stranger, inactive, former):
            self.train(user)
        User.objects.filter(pk=inactive.pk).update(is_active=False)
        self.assertEqual(self.names(), ["lifter", "former", "noah"])
        FriendshipService.unfriend(self.me, former.id)
        self.assertEqual(self.names(), ["lifter", "noah"])

    def test_items_are_the_feeds_with_hidden_values_hidden(self):
        pull_up = Exercise.objects.create(name="Story Pull Up", muscle_group="back", body_weight_share=100)
        for user in (self.noah, self.me):
            for hours, reps in [(100, 5), (2, 8)]:
                self.log(self.train(user, hours), pull_up, reps, 0, body_weight_used=180, body_weight_used_unit="lb")
        Kudos.objects.create(user=self.me, workout=Workout.objects.filter(user=self.noah).latest("id"), kind="fire")
        feed = {i["workout_id"]: i for i in self.client.get("/api/feed/").json()["results"]}
        for user in (self.noah, self.me):
            item, = self.story(user)["items"]
            self.assertEqual(item, feed[item["workout_id"]])
            estimate = next(pr for pr in item["prs"] if pr["kind"] == "e1rm")
            self.assertEqual(estimate["value"] is None, user == self.noah)
        self.assertNotContains(self.client.get("/api/feed/stories/"), "body_weight_used")

    def test_as_many_queries_for_twenty_friends_as_for_one(self):
        bench = Exercise.objects.create(name="Story Bench", muscle_group="chest")

        def trained(user):
            for hours, weight in [(100, 100), (3, 110), (2, 120)]:
                workout = self.train(user, hours)
                self.log(workout, bench, 5, weight)
                Kudos.objects.create(user=self.me, workout=workout)

        def queries():
            with CaptureQueriesContext(connection) as captured:
                people = self.people()
            self.assertTrue(all(len(p["items"]) == 2 for p in people[1:]))
            return len(captured)

        trained(self.noah)
        one = queries()
        for n in range(19):
            trained(self.friend(f"p{n}"))
        self.assertEqual(queries(), one)

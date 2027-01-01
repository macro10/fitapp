from datetime import date, datetime, timedelta, timezone as dt_timezone
from unittest.mock import patch

from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.test import APITestCase

from .models import Exercise, Kudos, PerformedExercise, Workout
from .services.feed_service import own_records
from .services.friendship_service import FriendshipService


class FeedPostAPITests(APITestCase):
    """What a post on the Feed shows besides the workout: when it was saved and who reacted (social-feed 02)."""

    def setUp(self):
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        FriendshipService.make_friends(self.me, self.noah)
        self.workout = Workout.objects.create(user=self.noah, name="W", total_volume=0)
        self.client.force_authenticate(self.me)

    def friend_of(self, *users, name):
        person = User.objects.create_user(username=name, password="pw")
        for user in users:
            FriendshipService.make_friends(user, person)
        return person

    def react(self, user, kind="fire", minutes_ago=0, workout=None):
        kudos = Kudos.objects.create(user=user, workout=workout or self.workout, kind=kind)
        Kudos.objects.filter(pk=kudos.pk).update(created_at=timezone.now() - timedelta(minutes=minutes_ago))

    def item(self, workout=None, url="/api/feed/"):
        res = self.client.get(url)
        self.assertEqual(res.status_code, 200)
        return next(i for i in res.json()["results"] if i["workout_id"] == (workout or self.workout).id)

    def names(self, **kwargs):
        return [r["user"]["username"] for r in self.item(**kwargs)["reacted_by"]]

    NOW = datetime(2026, 12, 16, 18, 0, tzinfo=dt_timezone.utc)

    def shown(self, saved_at, day, workout=None):
        """The Feed Item's saved_at at NOW."""
        workout = workout or self.workout
        Workout.objects.filter(pk=workout.pk).update(saved_at=saved_at, workout_day=day)
        with patch("django.utils.timezone.now", return_value=self.NOW):
            value = self.item(workout)["saved_at"]
        return value and parse_datetime(value)

    def test_saved_at_of_a_fresh_workout_is_when_it_was_saved_not_when_it_was_done(self):
        saved = self.NOW - timedelta(hours=5)
        self.assertEqual(self.shown(saved, date(2026, 12, 16)), saved)

    def test_saved_at_is_rounded_down_to_the_minute(self):
        saved = datetime(2026, 12, 16, 17, 59, 59, 999999, tzinfo=dt_timezone.utc)
        self.assertEqual(self.shown(saved, date(2026, 12, 16)), datetime(2026, 12, 16, 17, 59, tzinfo=dt_timezone.utc))

    def test_no_saved_at_from_24_hours_on(self):
        day = date(2026, 12, 15)
        almost = self.NOW - timedelta(hours=23, minutes=59)
        self.assertEqual(self.shown(almost, day), almost)
        self.assertIsNone(self.shown(self.NOW - timedelta(hours=24), day))

    def test_no_saved_at_when_logged_more_than_a_day_late(self):
        saved = self.NOW - timedelta(hours=1)
        self.assertEqual(self.shown(saved, date(2026, 12, 15)), saved)
        self.assertIsNone(self.shown(saved, date(2026, 12, 14)))

    def test_the_same_rule_for_the_viewers_own(self):
        mine = Workout.objects.create(user=self.me, name="Mine", total_volume=0)
        saved = self.NOW - timedelta(hours=1)
        self.assertEqual(self.shown(saved, date(2026, 12, 16), mine), saved)
        self.assertIsNone(self.shown(saved, date(2026, 12, 14), mine))
        self.assertIsNone(self.shown(self.NOW - timedelta(days=2), date(2026, 12, 14), mine))

    def test_nobody_reacted(self):
        self.assertEqual(self.item()["reacted_by"], [])

    def test_same_shape_as_on_the_workout_page(self):
        self.react(self.friend_of(self.me, self.noah, name="kim"), "strong")
        self.react(self.friend_of(self.noah, name="ana"), "fire", minutes_ago=1)
        reacted_by = self.item()["reacted_by"]
        self.assertEqual(
            [(r["user"]["username"], r["kind"], r["is_friend"]) for r in reacted_by],
            [("kim", "strong", True), ("ana", "fire", False)],
        )
        self.assertEqual(set(reacted_by[0]["user"]), {"id", "username"})
        whole = self.client.get(f"/api/feed/workouts/{self.workout.id}/").json()["reacted_by"]
        self.assertCountEqual(reacted_by, whole)

    def test_three_at_most_friends_first_then_newest(self):
        self.react(self.friend_of(self.noah, name="newest_other"), minutes_ago=1)
        self.react(self.friend_of(self.noah, name="older_other"), minutes_ago=2)
        self.react(self.friend_of(self.me, self.noah, name="old_friend"), minutes_ago=9)
        self.react(self.friend_of(self.me, self.noah, name="new_friend"), minutes_ago=5)
        item = self.item()
        self.assertEqual([r["user"]["username"] for r in item["reacted_by"]],
                         ["new_friend", "old_friend", "newest_other"])
        self.assertEqual((item["kudos_count"], item["reactions"]["fire"]), (4, 4))
        whole = self.client.get(f"/api/feed/workouts/{self.workout.id}/").json()
        self.assertEqual(len(whole["reacted_by"]), 4)

    def test_the_viewer_is_left_out_and_takes_no_place(self):
        for n in range(3):
            self.react(self.friend_of(self.noah, name=f"p{n}"), minutes_ago=n + 1)
        self.react(self.me, "strong")
        item = self.item()
        self.assertEqual([r["user"]["username"] for r in item["reacted_by"]], ["p0", "p1", "p2"])
        self.assertEqual((item["my_reaction"], item["kudos_count"]), ("strong", 4))

    def test_a_former_friend_of_the_owner_is_gone_even_if_a_friend_of_the_viewer(self):
        kim = self.friend_of(self.me, self.noah, name="kim")
        self.react(kim)
        self.assertEqual(self.names(), ["kim"])
        FriendshipService.unfriend(self.noah, kim.id)
        self.assertEqual(self.names(), [])
        self.assertEqual(self.item()["kudos_count"], 0)

    def test_own_workout(self):
        mine = Workout.objects.create(user=self.me, name="Mine", total_volume=0)
        self.react(self.noah, "kudos", workout=mine)
        item = self.item(workout=mine)
        self.assertEqual(item["reacted_by"], [
            {"user": {"id": self.noah.id, "username": "noah"}, "kind": "kudos", "is_friend": True},
        ])
        self.assertIsNone(item["my_reaction"])

    def test_the_friend_page_has_the_same_items(self):
        self.react(self.friend_of(self.me, self.noah, name="kim"))
        self.react(self.me)
        on_page = self.item(url=f"/api/feed/?user={self.noah.id}")
        self.assertEqual([r["user"]["username"] for r in on_page["reacted_by"]], ["kim"])
        self.assertEqual(on_page, self.item())

    def test_queries_do_not_grow_with_workouts_or_reactions(self):
        people = [self.friend_of(self.noah, name=f"p{n}") for n in range(5)]
        self.react(people[0])
        urls = ["/api/feed/", f"/api/feed/?user={self.noah.id}"]

        def queries():
            counts = []
            for url in urls:
                with CaptureQueriesContext(connection) as captured:
                    self.assertEqual(self.client.get(url).status_code, 200)
                counts.append(len(captured))
            return counts

        before = queries()
        for n in range(14):
            workout = Workout.objects.create(user=self.noah, name=f"W{n}", total_volume=0)
            for person in people:
                self.react(person, workout=workout)
        self.assertEqual(len(self.client.get(urls[0]).data["results"]), 15)
        self.assertEqual(queries(), before)

    def test_the_other_fields_are_still_there(self):
        self.assertEqual(set(self.item()) - {"saved_at", "reacted_by"}, {
            "workout_id", "user", "date", "workout_day", "name", "exercise_count", "total_sets", "total_volume",
            "cardio_duration_sec", "prs", "headline", "muscles", "kudos_count", "kudoed_by_me", "reactions",
            "my_reaction", "comment_count", "latest_comment", "is_own",
        })


class FeedHeadlineSetTests(APITestCase):
    """The real set behind a "heaviest" record on the Feed."""

    def setUp(self):
        self.me = User.objects.create_user(username="lifter", password="pw")
        self.noah = User.objects.create_user(username="noah", password="pw")
        FriendshipService.make_friends(self.me, self.noah)
        self.bench = Exercise.objects.create(name="Set Bench", muscle_group="chest")
        self.pull_up = Exercise.objects.create(name="Set Pull Up", muscle_group="back", body_weight_share=100)
        self.client.force_authenticate(self.me)

    def log(self, days_ago, *rows):
        """rows = (exercise, reps, weights, extra fields)."""
        workout = Workout.objects.create(user=self.noah, name="W", date=timezone.now() - timedelta(days=days_ago))
        for exercise, reps, weights, extra in rows:
            PerformedExercise.objects.create(workout=workout, exercise=exercise, **{
                "sets": len(reps), "reps_per_set": reps, "weights_per_set": weights, "weight_unit": "lb", **extra,
            })
        return workout

    def headline(self, workout):
        items = self.client.get("/api/feed/").json()["results"]
        return next(i for i in items if i["workout_id"] == workout.id)["headline"]

    def test_heaviest_has_the_best_set_at_that_weight(self):
        self.log(3, (self.bench, [5], [175], {}))
        workout = self.log(2, (self.bench, [5, 10], [185, 135], {}), (self.bench, [8, 6], [185, 185], {}))
        headline = self.headline(workout)
        self.assertEqual((headline["kind"], headline["value"]), ("heaviest", 185.0))
        self.assertEqual(headline["set"], {"weight": 185.0, "reps": 8, "weight_unit": "lb", "uses_body_weight": False})

    def test_the_set_is_in_the_unit_it_was_entered_in(self):
        self.log(3, (self.bench, [5], [80], {"weight_unit": "kg"}))
        workout = self.log(2, (self.bench, [5], [85], {"weight_unit": "kg"}))
        self.assertEqual(self.headline(workout)["set"],
                         {"weight": 85.0, "reps": 5, "weight_unit": "kg", "uses_body_weight": False})

    def test_an_added_weight_record_has_no_set_and_no_body_weight(self):
        body = {"body_weight_used": 183, "body_weight_used_unit": "lb"}
        self.log(3, (self.pull_up, [5], [10], body))
        headline = self.headline(self.log(2, (self.pull_up, [5], [25], body)))
        self.assertEqual((headline["kind"], headline["value"], headline["set"]), ("added", 25.0, None))
        self.assertNotIn("183", str(headline))
        self.assertNotIn("208", str(headline))

    def test_own_records_of_the_week_recap_stay_without_it(self):
        self.log(3, (self.bench, [5], [175], {}))
        workout = self.log(2, (self.bench, [8], [185], {}))
        self.assertEqual([(r["kind"], r["set"]) for r in own_records(self.noah, [workout])], [("heaviest", None)])

from datetime import date, timedelta, timezone as dt_timezone
from unittest.mock import patch

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import QuerySet
from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Crew, CrewMember, CrewWeek, Exercise, Friendship, PerformedExercise, SetGoal, Workout
from .services import set_goal_service
from .services.habit_goal_service import monday_of
from .services.muscle_balance_service import MUSCLE_GROUPS
from .services.set_goal_service import enough_training, next_area, suggested_level, training_order


class SuggestedLevelTests(SimpleTestCase):
    def test_level_from_the_weeks_with_sets(self):
        for windows, level in (
            ([0, 0, 0, 0, 0, 0, 0, 14], 'focus'),
            ([4, 4, 4, 10, 10, 10, 30, 30], 'normal'),
            ([0, 0, 0, 0, 0, 9, 10, 40], 'normal'),   # empty weeks don't pull it down
            ([0, 0, 0, 0, 0, 0, 12, 16], 'focus'),    # an even number: the middle of the two
            ([0, 0, 0, 0, 0, 0, 0, 8], 'maintain'),   # a tie takes the lower
            ([0, 0, 0, 0, 0, 0, 0, 12], 'normal'),
            ([0, 0, 0, 0, 0, 0, 0, 8.5], 'normal'),
            ([0, 0, 0, 0, 0, 0, 0, 12.5], 'focus'),
            ([0, 0, 0, 0, 0, 0, 0, 0.5], 'maintain'),
            ([50] * 8, 'focus'),
            ([0] * 8, 'off'),
        ):
            with self.subTest(windows=windows):
                self.assertEqual(suggested_level(windows), level)

    def test_enough_training_is_four_weeks_with_any(self):
        for name, windows, enough in (
            ('nothing', {'chest': [0] * 8, 'legs': [0] * 8}, False),
            ('three weeks', {'chest': [9, 0, 0, 9, 0, 0, 0, 9], 'legs': [9, 0, 0, 0, 0, 0, 0, 0]}, False),
            ('four weeks of one group', {'chest': [9, 0, 0, 9, 0, 9, 0, 9], 'legs': [0] * 8}, True),
            ('four weeks between the groups', {'chest': [1, 0, 0.5, 0, 0, 0, 0, 0], 'legs': [0, 0, 0, 0, 0, 0, 1, 1]}, True),
        ):
            with self.subTest(name):
                self.assertEqual(enough_training(windows), enough)


class TrainingOrderTests(SimpleTestCase):
    """Rows are (recent sets, goal, days since last trained), in the fixed group order; groups left out are off."""

    def check(self, rows, order, following):
        groups = [
            dict(zip(('recent_sets', 'goal', 'days_since'), rows.get(group, (0, None, None))), muscle_group=group)
            for group in MUSCLE_GROUPS
        ]
        ordered = training_order(groups)
        self.assertEqual([group['muscle_group'] for group in ordered][:len(order)], order)
        self.assertEqual(next_area(ordered), following)

    def test_order_and_next_area(self):
        for name, rows, order, following in (
            ('most sets short first', {'chest': (8, 10, 3), 'back': (2, 10, 3), 'legs': (5, 14, 3)},
             ['legs', 'back', 'chest'], 'legs'),
            ('trained today or yesterday goes after', {'chest': (1, 14, 1), 'back': (1, 14, 0), 'legs': (9, 10, 2)},
             ['legs', 'chest', 'back'], 'legs'),
            ('all short ones just trained', {'chest': (3, 10, 1), 'back': (10, 10, 4)}, ['back', 'chest'], None),
            ('a tie takes the longest ago', {'chest': (4, 10, 2), 'back': (4, 10, 5)}, ['back', 'chest'], 'back'),
            ('never trained is longest ago', {'chest': (0, 10, 400), 'legs': (0, 10, None)}, ['legs', 'chest'], 'legs'),
            ('a full tie takes the fixed order', {'legs': (4, 10, 2), 'back': (4, 10, 2)}, ['back', 'legs'], 'back'),
            ('all met: sets over the goal play no part', {'chest': (30, 10, 2), 'back': (10, 10, 3)},
             ['back', 'chest'], None),
            ('off comes last', {'chest': (0, None, None), 'core': (6, 6, 0)}, ['core', 'chest'], None),
            ('all off', {}, MUSCLE_GROUPS, None),
            ('helper sets only: not trained, but counted', {'arms': (5, 6, None), 'legs': (4, 6, 2)},
             ['legs', 'arms'], 'legs'),
            ('half a set short', {'arms': (5.5, 6, None)}, ['arms'], 'arms'),
        ):
            with self.subTest(name):
                self.check(rows, order, following)


class SetGoalAPITests(APITestCase):
    def setUp(self):
        self.today = timezone.now().astimezone(dt_timezone.utc).date()
        self.user = User.objects.create_user(username='aims', password='password123')
        self.other = User.objects.create_user(username='other', password='password123')
        self.client.force_authenticate(self.user)
        self.exercises = {group: Exercise.objects.create(name=f'{group} only', muscle_group=group) for group in MUSCLE_GROUPS}

    def log(self, days_ago, group, sets, user=None):
        workout = Workout.objects.create(user=user or self.user, workout_day=self.today - timedelta(days=days_ago))
        PerformedExercise.objects.create(
            workout=workout, exercise=self.exercises[group], sets=sets,
            reps_per_set=[5] * sets, weights_per_set=[100] * sets, weight_unit='lb')
        return workout

    def log_weeks(self, weeks_ago, group, sets):
        for weeks in weeks_ago:
            self.log(7 * weeks, group, sets)

    def get(self, today=None):
        res = self.client.get('/api/analytics/muscle-balance/', {'today': str(today or self.today)})
        self.assertEqual(res.status_code, 200, res.data)
        return res.json()

    def put(self, group, level, today=None):
        return self.client.put(
            f'/api/set-goals/{group}/', {'level': level, 'today': str(today or self.today)}, format='json')

    def levels(self, today=None):
        return {row['muscle_group']: row['level'] for row in self.get(today)['groups']}

    def assert_normal_and_not_stored(self):
        self.assertEqual({(row['level'], row['goal'], row['suggested']) for row in self.get()['groups']},
                         {('normal', 10, True)})
        self.assertFalse(SetGoal.objects.exists())

    def test_suggested_once_and_then_kept(self):
        self.log_weeks((1, 2, 5), 'chest', 14)
        self.log(5, 'chest', 14)
        self.log(5, 'legs', 5)
        self.log(57, 'core', 10)  # before the 8 windows
        answer = self.get()
        self.assertEqual({row['muscle_group']: (row['level'], row['goal'], row['suggested']) for row in answer['groups']}, {
            'chest': ('focus', 14, True), 'legs': ('maintain', 6, True), 'back': ('off', None, True),
            'shoulders': ('off', None, True), 'arms': ('off', None, True), 'core': ('off', None, True)})
        self.assertEqual(answer['order'], ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'])
        self.assertEqual(answer['next_area'], 'legs')
        before = self.levels()
        self.log(0, 'back', 20)
        self.log(0, 'legs', 20)
        self.assertEqual(self.levels(self.today + timedelta(days=1)), before)
        Workout.objects.all().delete()  # not even when there is no longer enough training
        self.assertEqual(self.levels(), before)
        self.assertEqual(SetGoal.objects.count(), 6)

    def test_new_user_gets_normal_everywhere(self):
        self.assert_normal_and_not_stored()
        answer = self.get()
        self.assertEqual((answer['next_area'], answer['order']), ('chest', MUSCLE_GROUPS))

    def test_one_workout_after_a_break_is_not_enough(self):
        self.log_weeks(range(9, 20), 'chest', 14)
        self.assert_normal_and_not_stored()
        self.log(0, 'legs', 14)
        self.assert_normal_and_not_stored()

    def test_three_weeks_are_not_enough_and_the_fourth_is(self):
        self.log(56, 'chest', 14)  # the day before the 8 windows
        self.log_weeks((0, 3), 'chest', 14)
        self.log(1, 'back', 14)    # the same week as the first
        self.log(20, 'back', 14)
        self.assert_normal_and_not_stored()
        self.log(55, 'legs', 6)    # the first day of the 8 windows
        self.assertEqual(self.levels(), {
            **dict.fromkeys(MUSCLE_GROUPS, 'off'), 'chest': 'focus', 'back': 'focus', 'legs': 'maintain'})
        self.assertEqual(SetGoal.objects.filter(suggested=True).count(), 6)

    def test_a_workout_in_the_future_does_not_count(self):
        self.log_weeks((1, 2, 3), 'chest', 14)
        self.log(-1, 'chest', 14)
        self.log(-3, 'chest', 14)
        self.assert_normal_and_not_stored()
        chest = self.get()['groups'][0]
        self.assertEqual((chest['recent_sets'], chest['days_since']), (0, 7))

    def test_a_pick_before_there_is_enough_training_stays(self):
        answer = self.put('legs', 'focus').json()
        self.assertEqual({row['muscle_group']: (row['level'], row['suggested']) for row in answer['groups']},
                         {**dict.fromkeys(MUSCLE_GROUPS, ('normal', True)), 'legs': ('focus', False)})
        self.assertEqual(self.get(), answer)
        self.assertEqual(list(SetGoal.objects.values_list('muscle_group', 'level', 'suggested')), [('legs', 'focus', False)])
        self.log_weeks(range(4), 'chest', 6)
        self.log_weeks(range(4), 'legs', 6)
        self.assertEqual({row['muscle_group']: (row['level'], row['suggested']) for row in self.get()['groups']},
                         {**dict.fromkeys(MUSCLE_GROUPS, ('off', True)), 'chest': ('maintain', True), 'legs': ('focus', False)})
        self.assertEqual(SetGoal.objects.count(), 6)

    def test_two_first_requests_at_once_store_one_row_and_give_one_answer(self):
        self.log_weeks(range(4), 'chest', 6)
        original = set_goal_service.sets_per_window

        def other_request_first(user, *args):
            windows = original(user, *args)
            SetGoal.objects.create(user=user, muscle_group='chest', level='focus', suggested=False)
            return windows

        with patch.object(set_goal_service, 'sets_per_window', other_request_first):
            answer = self.get()
        self.assertEqual(SetGoal.objects.filter(user=self.user).count(), 6)
        self.assertEqual((answer['groups'][0]['level'], answer['groups'][0]['suggested']), ('focus', False))
        with self.assertRaises(IntegrityError), transaction.atomic():
            SetGoal.objects.create(user=self.user, muscle_group='chest', level='off')

    def test_a_pick_while_a_get_stores_the_suggestions_wins(self):
        self.log_weeks(range(4), 'chest', 6)
        original = set_goal_service.sets_per_window
        picks = []

        def pick_first(*args):
            windows = original(*args)
            if not picks:
                picks.append('chest')
                self.assertEqual(self.put('chest', 'focus').status_code, 200)
            return windows

        with patch.object(set_goal_service, 'sets_per_window', pick_first):
            answer = self.get()
        self.assertEqual((answer['groups'][0]['level'], answer['groups'][0]['suggested']), ('focus', False))
        self.assertEqual(self.get(), answer)
        self.assertEqual(SetGoal.objects.count(), 6)

    def test_a_get_that_stores_the_suggestions_during_a_pick_does_not_undo_it(self):
        self.log_weeks(range(4), 'chest', 6)
        original = QuerySet.get
        gets = []

        def get_then_other_request(queryset, *args, **kwargs):
            try:
                return original(queryset, *args, **kwargs)
            except SetGoal.DoesNotExist:  # the pick found no row; now the GET stores all six
                gets.append(self.get())
                raise

        with patch.object(QuerySet, 'get', get_then_other_request):
            res = self.put('chest', 'focus')
        self.assertEqual((len(gets), gets[0]['groups'][0]['level']), (1, 'maintain'))
        self.assertEqual((res.status_code, res.json()['groups'][0]['level']), (200, 'focus'))
        self.assertEqual(self.get(), res.json())
        self.assertEqual(SetGoal.objects.count(), 6)

    def test_a_date_that_is_not_today_stores_nothing(self):
        self.log_weeks(range(10, 14), 'chest', 14)
        self.assertEqual(self.levels(self.today - timedelta(days=70)), {**dict.fromkeys(MUSCLE_GROUPS, 'off'), 'chest': 'focus'})
        self.assertFalse(SetGoal.objects.exists())

    def test_put_applies_at_once_and_answers_like_get(self):
        self.log(3, 'back', 6)
        res = self.put('back', 'maintain')
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.json(), self.get())
        back = res.json()['groups'][1]
        self.assertEqual((back['level'], back['goal'], back['suggested']), ('maintain', 6, False))
        self.assertNotEqual(res.json()['next_area'], 'back')
        self.assertEqual(self.put('back', 'focus').json()['groups'][1]['goal'], 14)
        for group in MUSCLE_GROUPS:
            answer = self.put(group, 'off').json()
        self.assertIsNone(answer['next_area'])

    def test_picking_the_suggested_level_is_a_choice(self):
        self.get()
        self.assertFalse(self.put('legs', 'normal').json()['groups'][4]['suggested'])

    def test_put_refuses_bad_input(self):
        for group, body, status in (
            ('wings', {'level': 'off', 'today': str(self.today)}, 404),
            ('chest', {'level': 'max', 'today': str(self.today)}, 400),
            ('chest', {'today': str(self.today)}, 400),
            ('chest', {'level': None, 'today': str(self.today)}, 400),
            ('chest', {'level': 'off'}, 400),
            ('chest', {'level': 'off', 'today': 'soon'}, 400),
            ('chest', {'level': 'off', 'today': str(self.today - timedelta(days=5))}, 400),
        ):
            with self.subTest(group=group, body=body):
                self.assertEqual(self.client.put(f'/api/set-goals/{group}/', body, format='json').status_code, status)
        self.assertFalse(SetGoal.objects.exists())
        self.client.force_authenticate(None)
        self.assertEqual(self.put('chest', 'off').status_code, 401)

    def test_only_put_is_allowed(self):
        for method in ('get', 'post', 'patch', 'delete'):
            with self.subTest(method):
                res = getattr(self.client, method)(
                    '/api/set-goals/chest/', {'level': 'off', 'today': str(self.today)}, format='json')
                self.assertEqual(res.status_code, 405)
        self.assertFalse(SetGoal.objects.exists())

    def test_goals_are_per_user(self):
        self.put('chest', 'focus')
        self.client.force_authenticate(self.other)
        self.assertEqual(self.levels()['chest'], 'normal')
        self.put('chest', 'off')
        self.client.force_authenticate(self.user)
        self.assertEqual(self.levels()['chest'], 'focus')

    def test_today_decides_the_seven_days(self):
        self.log(6, 'chest', 10)
        self.put('chest', 'normal')
        tomorrow = self.today + timedelta(days=1)
        self.assertEqual(self.get()['groups'][0]['recent_sets'], 10)
        self.assertNotEqual(self.get()['next_area'], 'chest')
        answer = self.get(tomorrow)
        self.assertEqual((answer['groups'][0]['recent_sets'], answer['groups'][0]['days_since']), (0, 7))

    def test_queries_are_fixed(self):
        self.log(3, 'chest', 3)
        for _ in range(2):
            with self.assertNumQueries(4):  # not enough training yet: reads the goals and the 8 windows
                self.get()
        with self.assertNumQueries(10):  # 6 to store the pick (4 are savepoints)
            self.put('chest', 'focus')
        for group in MUSCLE_GROUPS:
            self.log_weeks(range(8), group, 3)
        with self.assertNumQueries(6):  # stores the missing ones and reads them back
            self.get()
        with self.assertNumQueries(3):
            self.get()
        for group in MUSCLE_GROUPS:
            self.log_weeks(range(8), group, 3)
        with self.assertNumQueries(3):
            self.get()
        with self.assertNumQueries(7):  # 4 to change the pick (2 are savepoints)
            self.put('chest', 'normal')

    def test_friends_and_crew_see_nothing_of_it(self):
        low, high = sorted((self.user, self.other), key=lambda user: user.pk)
        Friendship.objects.create(user_low=low, user_high=high)
        monday = monday_of(self.today)
        crew = Crew.objects.create(name='Lifters', started_on=monday - timedelta(days=7))
        CrewWeek.objects.create(crew=crew, starts_on=monday, target=3)
        for user in (self.user, self.other):
            CrewMember.objects.create(crew=crew, user=user, joined_on=crew.started_on)
        workout = self.log(0, 'chest', 3)
        crew_workout = f'/api/crew/workouts/{workout.pk}/?today={self.today}'
        for_friends = ('/api/feed/', f'/api/feed/workouts/{workout.pk}/', f'/api/friends/{self.user.pk}/page/',
                       f'/api/crew/?today={self.today}', '/api/friends/')
        for_the_user = (crew_workout, '/api/profile/')  # a crew workout answers only its owner

        def seen(viewer, paths):
            self.client.force_authenticate(viewer)
            answers = {path: self.client.get(path) for path in paths}
            self.assertEqual({path: res.status_code for path, res in answers.items()}, dict.fromkeys(paths, 200))
            return {path: res.json() for path, res in answers.items()}

        before = seen(self.other, for_friends), seen(self.user, for_the_user)
        self.assertEqual(before[0]['/api/feed/']['results'][0]['workout_id'], workout.pk)
        self.assertEqual(before[1][crew_workout]['number'], 1)
        self.assertEqual(self.put('chest', 'focus').status_code, 200)
        self.assertEqual((seen(self.other, for_friends), seen(self.user, for_the_user)), before)

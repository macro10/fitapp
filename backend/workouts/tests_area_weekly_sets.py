"""`weekly_sets` in /api/analytics/areas/<group>/: 12 windows of 7 days against the Set Goal."""
from datetime import date, timedelta

from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APITestCase

from . import tests as base
from .models import Exercise, SetGoal


class AreaWeeklySetsAPITests(APITestCase):
    today = date(2026, 12, 16)  # a Wednesday
    log = base.AreaAPITests.log
    card = base.AreaAPITests.card
    area = base.AreaAPITests.area

    def setUp(self):
        self.user = User.objects.create_user(username='weekly', password='password123')
        self.client.force_authenticate(self.user)
        self.squat = Exercise.objects.create(name='Weekly squat', muscle_group='legs')
        self.deadlift = Exercise.objects.create(
            name='Weekly deadlift', muscle_group='back', secondaryMuscles=['hamstrings', 'glutes'])

    def weekly(self, group='legs'):
        return self.area(group)['weekly_sets']

    def sets(self, group='legs'):
        return [week['sets'] for week in self.weekly(group)['weeks']]

    def put(self, level, group='legs'):
        # A goal can only be changed today; it doesn't depend on the day the page is read for
        res = self.client.put(f'/api/set-goals/{group}/', {'level': level, 'today': str(timezone.now().date())},
                              format='json')
        self.assertEqual(res.status_code, 200, res.data)

    def test_twelve_windows_of_seven_days_oldest_first(self):
        # Days back: 6 is the 7th day of the last window, 7 the 8th; 83 is the first day of all, 84 before it
        for days_ago, sets in ((0, 1), (6, 2), (7, 4), (13, 8), (83, 3), (84, 50), (-1, 50)):
            self.log(days_ago, self.squat, sets)
        weekly = self.weekly()
        self.assertEqual(set(weekly), {'level', 'goal', 'weeks', 'met'})
        self.assertEqual([week['sets'] for week in weekly['weeks']], [3] + [0] * 9 + [12, 3])
        self.assertEqual(weekly['weeks'][0], {'starts_on': '2026-09-24', 'ends_on': '2026-09-30', 'sets': 3})
        self.assertEqual(weekly['weeks'][-1], {'starts_on': '2026-12-10', 'ends_on': '2026-12-16', 'sets': 3})
        for week, following in zip(weekly['weeks'], weekly['weeks'][1:]):
            self.assertEqual(date.fromisoformat(following['starts_on']),
                             date.fromisoformat(week['ends_on']) + timedelta(days=1))

    def test_a_secondary_muscle_counts_half(self):
        self.log(1, self.deadlift, 3)
        self.assertEqual((self.sets('legs')[-1], self.sets('back')[-1]), (1.5, 3))

    def test_the_same_as_the_muscle_balance_answer(self):
        for weeks_ago in range(6):  # enough training for suggested goals
            self.log(weeks_ago * 7 + 2, self.squat, 13)
            self.log(weeks_ago * 7 + 3, self.deadlift, 5)
        SetGoal.objects.create(user=self.user, muscle_group='chest', level='off', suggested=False)
        for group in ('legs', 'back', 'chest'):
            weekly, card = self.weekly(group), self.card(group)
            self.assertEqual((weekly['level'], weekly['goal'], weekly['weeks'][-1]['sets']),
                             (card['level'], card['goal'], card['recent_sets']), group)
        self.assertEqual((self.weekly('legs')['level'], self.weekly('back')['level']), ('focus', 'maintain'))

    def test_a_changed_goal_shows_at_once(self):
        self.log(1, self.squat, 6)
        for level, goal, met in (('focus', 14, 0), ('maintain', 6, 1), ('normal', 10, 0)):
            self.put(level)
            weekly = self.weekly()
            self.assertEqual((weekly['level'], weekly['goal'], weekly['met']), (level, goal, met))

    def test_off_has_no_goal_and_nothing_met_but_keeps_the_sets(self):
        self.log(1, self.squat, 20)
        self.put('off')
        weekly = self.weekly()
        self.assertEqual((weekly['level'], weekly['goal'], weekly['met']), ('off', None, None))
        self.assertEqual(weekly['weeks'][-1]['sets'], 20)

    def test_met_counts_weeks_at_exactly_the_goal(self):
        self.put('normal')
        self.log(1, self.squat, 10)
        self.log(8, self.squat, 9)
        self.log(9, self.deadlift, 1)  # 9.5
        self.log(15, self.squat, 11)
        self.log(84, self.squat, 10)  # before the 12 windows
        self.assertEqual(self.weekly()['met'], 2)

    def test_new_user(self):
        weekly = self.weekly()
        self.assertEqual((weekly['level'], weekly['goal'], weekly['met']), ('normal', 10, 0))
        self.assertEqual([week['sets'] for week in weekly['weeks']], [0] * 12)

    def test_another_users_sets_and_goals_do_not_count(self):
        other = User.objects.create_user(username='weekly-other', password='password123')
        self.log(1, self.squat, 20, user=other)
        SetGoal.objects.create(user=other, muscle_group='legs', level='focus')
        self.assertEqual((sum(self.sets()), self.weekly()['level']), (0, 'normal'))

    def test_the_old_fields_are_still_there(self):
        self.log(1, self.squat, 4)
        self.log(50, self.squat, 5)
        area = self.area()
        self.assertLessEqual({'state', 'recent_sets', 'usual_sets', 'weeks', 'sessions', 'sessions_total',
                              'last_vs_previous', 'lifts', 'strength'}, set(area))
        self.assertEqual([week['sets'] for week in area['weeks']], [5] + [0] * 6 + [4])
        self.assertEqual(area['weeks'], [{'ends_on': week['ends_on'], 'sets': week['sets']}
                                         for week in area['weekly_sets']['weeks'][-8:]])

    def test_the_sets_are_read_once(self):
        for group in ('legs', 'back', 'chest', 'arms', 'shoulders', 'core'):  # all stored, as after the first visit
            SetGoal.objects.create(user=self.user, muscle_group=group, level='normal')
        self.log(1, self.squat, 4)
        with CaptureQueriesContext(connection) as queries:
            self.area()
        self.assertEqual(len([q for q in queries if 'workouts_setgoal' in q['sql']]), 1)
        with CaptureQueriesContext(connection) as balance:
            self.card()
        for query in balance:  # the Muscle balance facts: once each
            self.assertEqual([q['sql'] for q in queries].count(query['sql']), 1, query['sql'])

"""`strength` in /api/analytics/areas/<group>/: the group's lifts in real logged sets, for all three periods at once."""
from datetime import date, datetime, timedelta, timezone

from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from . import tests as base
from .models import Exercise, PerformedExercise, Workout


class AreaStrengthAPITests(APITestCase):
    today = date(2026, 12, 16)
    log = base.AreaAPITests.log

    def setUp(self):
        self.user = User.objects.create_user(username='strong', password='password123')
        self.client.force_authenticate(self.user)
        self.bench = Exercise.objects.create(name='Strength bench', muscle_group='chest')
        self.press = Exercise.objects.create(name='Strength press', muscle_group='chest')
        self.dip = Exercise.objects.create(name='Strength dip', muscle_group='chest', body_weight_share=70)

    def sets(self, exercise, *logged, **fields):
        """One workout per (days ago, weight, reps)."""
        return [self.log(ago, exercise, 1, weight, reps_per_set=[reps], **fields) for ago, weight, reps in logged]

    def strength(self, today=None):
        res = self.client.get('/api/analytics/areas/chest/', {'today': today or self.today})
        self.assertEqual(res.status_code, 200, res.data)
        strength = res.json()['strength']
        for lift in strength['lifts']:
            for period in (lift['periods'] or {}).values():
                points = period['points']
                self.assertEqual(lift['sets'][points[-1]['set']], period['now'])
                self.assertEqual(lift['sets'][points[0]['set']], period['then'])
                days = [point['day'] for point in points]
                self.assertEqual(days, sorted(set(days)))
        return strength

    def lift(self, **kwargs):
        lifts = self.strength(**kwargs)['lifts']
        self.assertEqual(len(lifts), 1)
        return lifts[0]

    def day(self, ago):
        return str(self.today - timedelta(days=ago))

    def values(self, period):
        return [point['value'] for point in period['points']]

    def test_then_now_and_line_are_the_real_sets(self):
        self.sets(self.bench, (90, 175, 3), (87, 175, 3), (85, 175, 3), (45, 180, 3), (1, 187.5, 3))
        lift = self.lift()
        self.assertEqual((lift['exercise_id'], lift['name'], lift['body_weight_share'], lift['sessions'],
                          lift['last_day'], lift['status']),
                         (self.bench.id, 'Strength bench', None, 5, self.day(1), 'counted'))
        quarter, half = lift['periods']['3m'], lift['periods']['6m']
        self.assertEqual(quarter['now'], {
            'weight': 187.5, 'reps': 3, 'weight_unit': 'lb', 'uses_body_weight': False, 'body_weight_used': None,
            'body_weight_used_unit': None, 'workout_day': self.day(1)})
        self.assertEqual((quarter['then']['weight'], quarter['then']['workout_day']), (175, self.day(85)))
        self.assertEqual((quarter['change'], quarter['sessions'], quarter['scale']), (0.0714, 2, 'weight'))
        self.assertEqual([(p['day'], p['value'], p['record']) for p in quarter['points']],
                         [(self.day(84), 175, False), (self.day(45), 180, True), (self.day(1), 187.5, True)])
        self.assertEqual((half['sessions'], half['points'][0]['day']), (5, self.day(85)))  # from its 3rd workout
        self.assertEqual(lift['best_set'], quarter['now'])

    def test_mixed_units_keep_the_set_as_entered(self):
        self.sets(self.bench, (90, 220, 5), (87, 220, 5), (85, 220, 5), (45, 220, 5))
        self.sets(self.bench, (1, 102.5, 5), weight_unit='kg')
        period = self.lift()['periods']['3m']
        self.assertEqual((period['now']['weight'], period['now']['weight_unit']), (102.5, 'kg'))
        self.assertEqual(period['then']['weight_unit'], 'lb')
        self.assertAlmostEqual(self.values(period)[0], 220)
        self.assertAlmostEqual(self.values(period)[-1], 225.97, places=1)
        self.assertAlmostEqual(period['change'], 0.0271, places=3)

    def test_a_lift_that_grew_in_reps_has_a_scale_in_reps(self):
        self.sets(self.bench, (90, 100, 5), (87, 100, 5), (85, 100, 5), (45, 100, 5), (1, 100, 8))
        period = self.lift()['periods']['3m']
        self.assertEqual((period['scale'], self.values(period), period['change']), ('reps', [5, 5, 8], 0.0857))

    def test_the_line_goes_the_way_of_the_change_when_weight_and_reps_both_move(self):
        self.sets(self.bench, (90, 200, 1), (87, 200, 1), (85, 200, 1), (45, 200, 1), (1, 190, 6))
        period = self.lift()['periods']['3m']
        self.assertGreater(period['change'], 0)
        self.assertGreater(self.values(period)[-1], self.values(period)[0])
        self.assertEqual(self.values(period)[-1], 190)

    def test_bodyweight_with_weigh_ins_counts_the_load(self):
        self.sets(self.dip, (90, 0, 8), (87, 0, 8), (85, 0, 8), (45, 0, 8), (1, 25, 8),
                  body_weight_used=180, body_weight_used_unit='lb')
        lift = self.lift()
        period = lift['periods']['3m']
        self.assertEqual(lift['body_weight_share'], 70)
        self.assertEqual((period['scale'], self.values(period)), ('load', [126, 126, 151]))
        now = period['now']
        self.assertEqual((now['weight'], now['uses_body_weight'], now['body_weight_used']), (25, True, 180))

    def test_bodyweight_without_weigh_ins_counts_reps(self):
        self.sets(self.dip, (90, 0, 8), (87, 0, 8), (85, 0, 8), (45, 0, 10), (1, 0, 35))
        lift = self.lift()
        period = lift['periods']['3m']
        self.assertEqual((period['scale'], self.values(period)), ('reps', [8, 10, 35]))
        self.assertEqual((period['now']['uses_body_weight'], period['now']['body_weight_used']), (True, None))
        self.assertEqual([(row['reps'], row['record']) for row in lift['best_by_reps'] if row['set']],
                         [('7-9', False), ('10-12', False), ('13+', False)])

    def test_more_reps_at_a_lower_body_weight_is_drawn_in_load_when_the_level_fell(self):
        self.sets(self.dip, (90, 0, 8), (87, 0, 8), (85, 0, 8), (45, 0, 8), body_weight_used=180, body_weight_used_unit='lb')
        self.sets(self.dip, (1, 0, 9), body_weight_used=150, body_weight_used_unit='lb')
        period = self.lift()['periods']['3m']
        self.assertLess(period['change'], 0)
        self.assertEqual((period['scale'], self.values(period)[-1]), ('load', 105))
        self.assertLess(self.values(period)[-1], self.values(period)[0])

    def test_reps_above_30_are_drawn_as_logged(self):
        self.sets(self.dip, (90, 0, 35), (87, 0, 35), (85, 0, 35), (45, 0, 35), (1, 0, 45))
        period = self.lift()['periods']['3m']
        self.assertEqual((period['scale'], self.values(period), period['change']), ('reps', [35, 35, 45], 0))

    def test_reps_above_30_at_the_same_weight_are_drawn_in_reps_both_ways(self):
        for exercise, then, now in ((self.bench, 35, 45), (self.press, 45, 35)):
            self.sets(exercise, (90, 50, then), (87, 50, then), (85, 50, then), (45, 50, then))
            self.sets(exercise, (1, 22.68, now), weight_unit='kg')  # 50 lb
        for lift in self.strength()['lifts']:
            period = lift['periods']['3m']
            then, now = (35, 45) if lift['exercise_id'] == self.bench.id else (45, 35)
            self.assertEqual((period['scale'], self.values(period), period['change']), ('reps', [then, then, now], 0))

    def test_reps_above_30_with_another_weight_in_between_stay_in_weight(self):
        # 55 lb x 32 is the best of the three, but in reps at 50 lb (counted up to 30) it would sit below the 45
        for exercise, then in ((self.bench, 35), (self.press, 20)):
            self.sets(exercise, (90, 50, then), (87, 50, then), (85, 50, then), (45, 55, 32), (1, 50, 45))
        values = {lift['exercise_id']: (lift['periods']['3m']['scale'], self.values(lift['periods']['3m']))
                  for lift in self.strength()['lifts']}
        self.assertEqual(values, {self.bench.id: ('weight', [50, 55, 50]), self.press.id: ('weight', [41.67, 55, 50])})

    def test_reps_up_to_30_with_another_weight_in_between_stay_in_reps(self):
        self.sets(self.bench, (90, 100, 5), (87, 100, 5), (85, 100, 5), (45, 105, 5), (1, 100, 8))
        period = self.lift()['periods']['3m']
        self.assertEqual((period['scale'], self.values(period)), ('reps', [5, 6.75, 8]))

    def test_bodyweight_reps_above_30_are_drawn_in_reps(self):
        self.sets(self.dip, (90, 0, 45), (87, 0, 45), (85, 0, 45), (45, 0, 45), (1, 0, 35))
        period = self.lift()['periods']['3m']
        self.assertEqual((period['scale'], self.values(period), period['change']), ('reps', [45, 45, 35], 0))
        PerformedExercise.objects.update(body_weight_used=180, body_weight_used_unit='lb')
        period = self.lift()['periods']['3m']
        self.assertEqual((period['scale'], self.values(period), period['change']), ('reps', [45, 45, 35], 0))

    def test_a_record_is_marked_only_on_the_day_of_its_set(self):
        self.sets(self.bench, (90, 100, 5), (87, 100, 5), (85, 100, 5), (45, 100, 5), (10, 110, 5), (5, 100, 5))
        points = self.lift()['periods']['3m']['points']
        self.assertEqual([(point['day'], point['record']) for point in points][-2:],
                         [(self.day(10), True), (self.day(5), False)])
        self.assertEqual(points[-1]['set'], points[-2]['set'])  # the later day still stands on the record set

    def test_a_drop(self):
        self.sets(self.bench, (90, 100, 5), (87, 100, 5), (85, 100, 5), (45, 100, 5), (1, 90, 5))
        period = self.lift()['periods']['3m']
        self.assertEqual((period['change'], self.values(period)), (-0.1, [100, 100, 90]))
        self.assertFalse(any(point['record'] for point in period['points']))

    def test_new_and_older_lifts_have_their_best_set_and_no_comparison(self):
        self.sets(self.bench, (9, 100, 5), (2, 90, 5))
        self.sets(self.press, (70, 60, 5), (60, 65, 5), (58, 62, 5), (56, 60, 5))
        strength = self.strength()
        new, older = strength['lifts']
        self.assertEqual((new['status'], new['sessions'], new['periods'], new['best_set']['weight']), ('new', 2, None, 100))
        self.assertEqual((older['status'], older['last_day'], older['periods'], older['best_set']['weight']),
                         ('older', self.day(56), None, 65))
        self.assertEqual(strength['main_lift'], dict.fromkeys(('3m', '6m', '1y'), self.bench.id))

    def test_no_lifts(self):
        self.assertEqual(self.strength(), {'main_lift': {'3m': None, '6m': None, '1y': None}, 'lifts': []})

    def test_main_lift_has_the_most_sessions_in_the_period_then_the_most_recent(self):
        self.sets(self.bench, *[(ago, 100, 5) for ago in (150, 140, 130, 120, 110, 100, 90, 60, 30, 2)])
        self.sets(self.press, *[(ago, 60, 5) for ago in (40, 30, 20, 10)])
        self.sets(self.dip, (1, 0, 5))  # new: never the main lift while another counts
        self.assertEqual(self.strength()['main_lift'],
                         {'3m': self.press.id, '6m': self.bench.id, '1y': self.bench.id})
        self.sets(self.bench, (3, 100, 5))  # 4 each in 3 months: bench was done last
        self.assertEqual(self.strength()['main_lift']['3m'], self.bench.id)

    def test_best_weight_by_reps_with_recent_records(self):
        self.log(60, self.bench, 3, reps_per_set=[5, 8, 11], weights_per_set=[100, 90, 80])
        self.log(29, self.bench, 2, reps_per_set=[6, 8], weights_per_set=[110, 90])
        self.log(5, self.bench, 2, reps_per_set=[2, 4], weights_per_set=[130, 105])
        rows = self.lift()['best_by_reps']
        self.assertEqual(
            [(r['reps'], r['set'] and (r['set']['weight'], r['set']['reps'], r['set']['workout_day']), r['record'])
             for r in rows],
            [('1-3', (130, 2, self.day(5)), False),  # the first in its range beats nothing
             ('4-6', (110, 6, self.day(29)), True),
             ('7-9', (90, 8, self.day(60)), False),  # a tie is no record
             ('10-12', (80, 11, self.day(60)), False),
             ('13+', None, False)])

    def test_the_same_weight_in_lb_and_kg_is_no_record(self):
        self.sets(self.bench, (60, 220.46, 5))
        self.sets(self.bench, (5, 100, 5), weight_unit='kg')  # 220.462 lb
        row = self.lift()['best_by_reps'][1]
        self.assertEqual((row['set']['workout_day'], row['record']), (self.day(5), False))  # heavier, but not visibly

    def test_a_record_30_days_ago_is_not_recent(self):
        self.sets(self.bench, (60, 100, 5), (30, 110, 5))
        self.assertFalse(self.lift()['best_by_reps'][1]['record'])

    def test_two_workouts_on_one_day_are_one_point(self):
        self.sets(self.bench, (20, 100, 5), (10, 100, 5), (5, 105, 5), (5, 110, 5))
        period = self.lift()['periods']['3m']
        self.assertEqual((len(period['points']), period['sessions'], period['now']['weight']), (1, 4, 110))

    def test_today_is_the_users_day_in_makassar_and_new_york(self):
        self.sets(self.bench, (20, 100, 5), (10, 100, 5))
        for when, today in ((datetime(2026, 12, 15, 20, tzinfo=timezone.utc), date(2026, 12, 16)),  # Makassar 04:00
                            (datetime(2026, 12, 16, 3, tzinfo=timezone.utc), date(2026, 12, 15))):  # New York 22:00
            workout = Workout.objects.create(user=self.user, workout_day=today, date=when, name='Night')
            PerformedExercise.objects.create(workout=workout, exercise=self.bench, sets=1, reps_per_set=[5],
                                             weights_per_set=[120], weight_unit='lb')
            lift = self.lift(today=today)
            self.assertEqual((lift['last_day'], lift['periods']['3m']['now']['workout_day']), (str(today), str(today)))
            workout.delete()

    def test_only_the_own_lifts_of_the_group_and_a_fixed_number_of_queries(self):
        other = User.objects.create_user(username='strong-other', password='password123')
        self.sets(self.bench, (3, 500, 5), user=other)
        self.sets(Exercise.objects.create(name='Strength row', muscle_group='back'), (3, 100, 5))
        self.assertEqual(self.strength()['lifts'], [])
        self.sets(self.bench, (3, 100, 5))
        with CaptureQueriesContext(connection, ) as one:
            self.strength()
        self.sets(self.bench, *[(ago, 100, 5) for ago in range(4, 60, 5)])
        self.sets(self.press, *[(ago, 100, 5) for ago in range(4, 60, 5)])
        with self.assertNumQueries(len(one)):
            self.strength()

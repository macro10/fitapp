"""Strength Score (pure functions) and the staff page that checks it on the signed-in user's own history."""
import random
import time
from datetime import date, datetime, timedelta, timezone as dt_timezone
from itertools import count

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase

from .models import Exercise, PerformedExercise, Workout
from .services.records_service import new_york_today
from .services.strength_score_service import Lift, strength_score
from .strength_check import group_periods, jumps_of, page_today

TODAY = date(2026, 12, 28)
PAGE = '/admin/strength-check/'
User = get_user_model()
_ids = count(1)


def exercise(name='Bench Press', **fields):
    return Exercise(id=next(_ids), name=name, muscle_group='chest', category='strength', **fields)


def row(lift, days_ago, weight, reps, sets=1, today=TODAY, **fields):
    day = today - timedelta(days=days_ago)
    workout = Workout(id=next(_ids), workout_day=day, date=datetime(day.year, day.month, day.day, 12, tzinfo=dt_timezone.utc))
    return PerformedExercise(id=next(_ids), workout=workout, exercise=lift, sets=sets, reps_per_set=[reps] * sets,
                             weights_per_set=[weight] * sets, **{'weight_unit': 'lb', **fields})


def score(*rows_per_lift, days=84, today=TODAY, max_reps=None, by_sets=False):
    lifts = [Lift(rows, max_reps) for rows in rows_per_lift]
    return strength_score(lifts, today - timedelta(days=days), today, by_sets=by_sets)


def steady(lift, weight, days=range(100, -1, -7), reps=5, **fields):
    return [row(lift, ago, weight, reps, **fields) for ago in days]


class StrengthScoreTests(SimpleTestCase):
    def test_steady_gain(self):
        result = score([row(exercise(), ago, 200 - ago, 5) for ago in range(110, -1, -10)])
        # Level at the start (84 days ago) = the 90-days-ago workout: 110 -> 200
        self.assertAlmostEqual(result['score'], (200 / 110 - 1) * 100)
        self.assertEqual(result['line'][0], {'day': TODAY - timedelta(days=84), 'score': 0, 'mover': None})
        values = [point['score'] for point in result['line']]
        self.assertEqual(values, sorted(values))

    def test_the_score_is_the_plain_mean_of_the_lifts(self):
        a, b = exercise('A'), exercise('B')
        result = score(steady(a, 100, [90, 87, 85, 45]) + [row(a, 1, 120, 5)], steady(b, 50, [90, 87, 85, 45]) + [row(b, 1, 55, 5)])
        self.assertAlmostEqual(result['score'], 15)
        self.assertEqual(len(result['counted']), 2)

    def test_by_sets_weighs_each_lift_by_its_sets_in_the_period(self):
        a, b = exercise('A'), exercise('B')
        result = score(steady(a, 100, [90, 87, 85, 45]) + [row(a, 1, 120, 5, sets=3)],
                       steady(b, 50, [90, 87, 85, 45]) + [row(b, 1, 55, 5, sets=1)], by_sets=True)
        self.assertAlmostEqual(result['score'], (4 * 20 + 2 * 10) / 6)

    def test_one_light_day_is_no_drop(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 80, 70, 60, 50, 40, 30, 20, 10]) + [row(lift, 0, 50, 5)]
        self.assertEqual(score(rows)['score'], 0)

    def test_a_level_holds_the_28_days_up_to_it(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 87, 85, 60, 28])
        self.assertEqual(score(rows + [row(lift, 1, 80, 5)])['score'], 0)  # 27 days later
        self.assertAlmostEqual(score(rows + [row(lift, 0, 80, 5)])['score'], -20)  # 28 days later

    def test_a_new_lift_counts_0_before_its_own_start(self):
        a, b = exercise('A'), exercise('B')
        first = steady(a, 100, [90, 87, 85]) + [row(a, 60, 120, 5), row(a, 40, 120, 5), row(a, 20, 120, 5)]
        joining = [row(b, 30, 40, 5), row(b, 25, 45, 5), row(b, 20, 50, 5)]
        result = score(first, joining)
        self.assertAlmostEqual(result['score'], 10)  # +20% and 0%
        self.assertAlmostEqual(result['line'][1]['score'], 10)  # 60 days ago, long before B: no jump when it joins
        self.assertAlmostEqual(score(first, joining + [row(b, 5, 55, 5)])['score'], 15)

    def test_a_lift_the_user_stopped_leaves_score_and_line(self):
        a, b = exercise('A'), exercise('B')
        stopped = steady(a, 100, [90, 87, 85]) + [row(a, 70, 70, 5), row(a, 60, 70, 5)]
        kept = steady(b, 100, [90, 87, 85, 45]) + [row(b, 1, 105, 5)]
        result = score(stopped, kept)
        self.assertAlmostEqual(result['score'], 5)
        self.assertEqual([lift.exercise.name for lift in result['counted']], ['B'])
        self.assertEqual(result['line'], score(kept)['line'])

    def test_a_lift_counts_until_8_weeks_after_its_last_workout(self):
        lift = exercise()
        self.assertEqual(score(steady(lift, 100, [70, 60, 55]))['score'], 0)
        nothing = score(steady(lift, 100, [70, 60, 56]))
        self.assertEqual((nothing['score'], nothing['counted'], nothing['line']), (None, [], []))
        # A break of 55 days goes on, one of 56 starts again
        self.assertEqual(score(steady(lift, 100, [75, 65, 60, 5]))['score'], 0)
        self.assertIsNone(score(steady(lift, 100, [75, 65, 61, 5]))['score'])

    def test_the_best_set_of_a_workout_counts_wherever_it_is(self):
        lift = exercise()
        for weights in ([120, 100], [100, 120]):
            last = row(lift, 1, 100, 5, sets=2)
            last.weights_per_set = weights
            self.assertAlmostEqual(score(steady(lift, 100, [90, 87, 85, 45]) + [last])['score'], 20)

    def test_a_long_break_needs_three_workouts_again_and_keeps_the_first_baseline(self):
        lift = exercise()
        before = steady(lift, 100, [180, 175, 170, 150])
        back = [row(lift, 20, 70, 5), row(lift, 15, 80, 5), row(lift, 10, 90, 5)]
        self.assertIsNone(score(before, days=182)['score'])
        self.assertIsNone(score(before + back[:2], days=182)['score'])
        self.assertAlmostEqual(score(before + back, days=182)['score'], -10)
        # In a period that starts during the break the baseline is the return
        self.assertEqual(score(before + back, days=84)['score'], 0)

    def test_high_reps_are_capped_at_30(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 87, 85, 45], reps=30)
        self.assertEqual(score(rows + [row(lift, 1, 100, 50)])['score'], 0)
        self.assertAlmostEqual(score(rows + [row(lift, 1, 110, 50)])['score'], 10)

    def test_the_12_rep_variant_ignores_longer_sets(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 87, 85, 45], reps=10)
        self.assertGreater(score(rows + [row(lift, 1, 100, 20)])['score'], 20)
        self.assertEqual(score(rows + [row(lift, 1, 100, 20)], max_reps=12)['score'], 0)
        self.assertIsNone(score(steady(lift, 100, reps=15), max_reps=12)['score'])

    def test_more_reps_and_more_weight_both_count(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 87, 85, 45], reps=5)
        self.assertAlmostEqual(score(rows + [row(lift, 1, 100, 10)])['score'], ((40 / 35) - 1) * 100)
        self.assertAlmostEqual(score(rows + [row(lift, 1, 110, 5)])['score'], 10)

    def test_bodyweight_counts_the_body_weight_used(self):
        lift = exercise('Pull-up', body_weight_share=100)
        used = {'body_weight_used': 200, 'body_weight_used_unit': 'lb'}
        rows = steady(lift, 0, [90, 87, 85, 45], **used)
        self.assertAlmostEqual(score(rows + [row(lift, 1, 20, 5, **used)])['score'], 10)
        # Rows from before the first weigh-in can't be compared with these: left out
        older = steady(lift, 0, [120, 110, 100])
        self.assertAlmostEqual(score(older + rows + [row(lift, 1, 20, 5, **used)])['score'], 10)

    def test_without_any_load_the_reps_alone_count(self):
        for lift in (exercise('Pull-up', body_weight_share=100), exercise('Crunch')):
            rows = steady(lift, 0, [90, 87, 85, 45], reps=5)
            self.assertAlmostEqual(score(rows + [row(lift, 1, 0, 10)])['score'], ((40 / 35) - 1) * 100)

    def test_bodyweight_without_body_weight_used_never_compares_added_weight(self):
        lift = exercise('Pull-up', body_weight_share=100)
        rows = steady(lift, 0, [90, 87, 85, 45], reps=5)
        self.assertEqual(score(rows + [row(lift, 1, 25, 5)])['score'], 0)

    def test_kg_and_lb_are_the_same_weight(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 87, 85, 45], weight_unit='kg')
        self.assertAlmostEqual(score(rows + [row(lift, 1, 220.462, 5)])['score'], 0, places=2)

    def test_too_little_data(self):
        lift = exercise()
        self.assertIsNone(score()['score'])
        self.assertIsNone(score([row(lift, 1, 100, 5)])['score'])
        self.assertIsNone(score(steady(lift, 100, [5, 1]))['score'])
        self.assertIsNone(score([row(lift, ago, 100, 0) for ago in (3, 2, 1)])['score'])
        self.assertEqual(score(steady(lift, 100, [5, 3, 1]))['score'], 0)

    def test_today_is_the_users_own_day(self):
        lift = exercise()
        rows = steady(lift, 100, [90, 87, 85, 45]) + [row(lift, 0, 110, 5)]
        self.assertAlmostEqual(score(rows)['score'], 10)  # Makassar: already the 28th
        self.assertEqual(score(rows, today=TODAY - timedelta(days=1))['score'], 0)  # New York: still the 27th


class StrengthScorePropertyTests(SimpleTestCase):
    """Random histories: lifts that start late, stop, pause and come back."""

    def histories(self):
        rng = random.Random(1)
        for _ in range(150):
            histories = []
            for n in range(rng.randint(1, 5)):
                lift, ago, end = exercise(f'Lift {n}'), rng.randint(5, 250), rng.choice([0, 0, 0, 40, 70])
                rows = []
                while ago >= end:
                    rows.append(row(lift, ago, rng.randint(50, 150), rng.randint(1, 35), sets=rng.randint(1, 5)))
                    ago -= rng.choice([2, 4, 7, 7, 10, 60])
                if rows:
                    histories.append(rows)
            yield histories, rng.choice([84, 182, 364])

    def test_headline_is_the_end_of_the_line_and_the_mean_of_the_listed_changes(self):
        scored = 0
        for histories, days in self.histories():
            start = TODAY - timedelta(days=days)
            for by_sets in (False, True):
                result = score(*histories, days=days, by_sets=by_sets)
                counted = result['counted']
                self.assertEqual(set(result['changes']), {lift.exercise.id for lift in counted})
                if not counted:
                    self.assertEqual((result['score'], result['line']), (None, []))
                    continue
                scored += 1
                weights = [sum(r.sets for rows in histories for r in rows
                               if r.exercise is lift.exercise and r.workout.workout_day > start) if by_sets else 1
                           for lift in counted]
                changes = [result['changes'][lift.exercise.id]['change'] for lift in counted]
                mean = sum(w * c for w, c in zip(weights, changes)) / sum(weights)
                self.assertAlmostEqual(result['score'], mean)
                self.assertEqual(result['score'], result['line'][-1]['score'])
                self.assertEqual(result['line'][0]['score'], 0)
        self.assertGreater(scored, 100)

    def test_a_lift_moves_nothing_up_to_the_day_it_joins(self):
        joined = 0
        for histories, days in self.histories():
            result = score(*histories, days=days)
            count_today = len(result['counted'])
            for lift in result['counted']:
                others = [rows for rows in histories if rows[0].exercise is not lift.exercise]
                line_of_others = {point['day']: point['score'] for point in score(*others, days=days)['line']}
                for point in result['line']:
                    if point['day'] > result['changes'][lift.exercise.id]['start'].day:
                        break
                    if point['day'] in line_of_others:
                        joined += 1
                        self.assertAlmostEqual(
                            point['score'], line_of_others[point['day']] * (count_today - 1) / count_today)
        self.assertGreater(joined, 100)


class StrengthCheckTests(SimpleTestCase):
    def three_months(self, rows):
        return group_periods(rows, TODAY)[0]

    def test_variants_and_lift_rows(self):
        lift = exercise()
        period = self.three_months(steady(lift, 175, [90, 87, 85, 45], reps=3) + [row(lift, 1, 187.5, 3)])
        self.assertEqual([v['score_text'] for v in period['variants']], ['+7%'] * 3)
        shown = period['lifts'][0]
        self.assertEqual((shown['name'], shown['start'], shown['now'], shown['change']),
                         ('Bench Press', '175 lb x 3', '187.5 lb x 3', '+7%'))

    def test_a_jump_names_the_two_workouts_and_the_lift(self):
        lift = exercise()
        period = self.three_months(steady(lift, 100, [90, 87, 85, 60]) + [row(lift, 50, 105, 5), row(lift, 40, 111, 5)])
        jumps = period['variants'][0]['jumps']  # exactly 5 points is no flag, 6 is
        self.assertEqual([(j['from'], j['to'], j['points_text'], j['lift']) for j in jumps],
                         [(TODAY - timedelta(days=50), TODAY - timedelta(days=40), '+6.0', 'Bench Press')])

    def test_a_jump_shows_one_decimal(self):
        line = [{'day': TODAY, 'score': value, 'mover': 'A'} for value in (0, 5.04, 10.44, 5.04)]
        self.assertEqual([jump['points_text'] for jump in jumps_of(line)], ['+5.4', '-5.4'])

    def test_flags_a_change_against_the_lift_trend(self):
        lift = exercise()
        # Up since the start, but the last four weeks are well below the eight before
        rows = steady(lift, 100, [90, 87, 85]) + [row(lift, 50, 150, 5), row(lift, 10, 110, 5), row(lift, 5, 110, 5)]
        shown = self.three_months(rows)['lifts'][0]
        self.assertEqual((shown['change'], shown['trend'], shown['disagrees']), ('+10%', 'falling', True))
        # And the other way round
        rows = steady(lift, 100, [90, 87, 85]) + [row(lift, 50, 70, 5), row(lift, 10, 85, 5), row(lift, 5, 85, 5)]
        shown = self.three_months(rows)['lifts'][0]
        self.assertEqual((shown['change'], shown['trend'], shown['disagrees']), ('-15%', 'rising', True))
        self.assertFalse(self.three_months(steady(lift, 100))['lifts'][0]['disagrees'])

    def test_lifts_that_do_not_count_say_why(self):
        few, old, back = exercise('Few'), exercise('Old'), exercise('Back again')
        gone, pull_up = exercise('Gone'), exercise('Pull-up', body_weight_share=100)
        period = self.three_months(
            [row(few, 1, 50, 5), row(few, 3, 50, 5)] + steady(old, 100, [90, 87, 85, 70])
            + steady(back, 100, [160, 155, 150, 5]) + steady(gone, 100, [300, 290, 280])
            + steady(pull_up, 0, [20, 15, 10]) + [row(pull_up, 5, 0, 5, body_weight_used=200, body_weight_used_unit='lb')])
        self.assertEqual(period['lifts'], [])
        self.assertEqual([(lift['name'], lift['reason']) for lift in period['left_out']], [
            ('Back again', '1 of 3 sessions since a long break'),
            ('Few', '2 of 3 sessions'),
            ('Old', 'not done for 8 weeks'),
            ('Pull-up', '1 of 3 sessions that can be compared'),
        ])

    def test_not_done_for_8_weeks_only_without_any_logged_session(self):
        def reason(rows):
            return self.three_months(rows)['left_out'][0]['reason']

        not_done, not_comparable = 'not done for 8 weeks', 'no session in 8 weeks that can be compared'
        crunch, pull_up = exercise('Crunch'), exercise('Pull-up', body_weight_share=100)
        weighted = steady(crunch, 25, [80, 75, 70])
        weighed = steady(pull_up, 0, [80, 75, 70], body_weight_used=200, body_weight_used_unit='lb')
        self.assertEqual(reason(weighted), not_done)
        self.assertEqual(reason(weighted + steady(crunch, 0, [20, 10, 2])), not_comparable)
        self.assertEqual(reason(weighed + steady(pull_up, 0, [20, 10, 2])), not_comparable)
        self.assertEqual(reason(weighted + [row(crunch, 55, 0, 5)]), not_comparable)
        self.assertEqual(reason(weighted + [row(crunch, 56, 0, 5)]), not_done)


class StrengthCheckPageTests(TestCase):
    def setUp(self):
        self.staff = User.objects.create_user('coach', password='test-Pass-123', is_staff=True)
        self.other = User.objects.create_user('someone', password='test-Pass-123')

    def log(self, user, name, weights, group='chest', today=None):
        lift = Exercise.objects.create(name=name, muscle_group=group, category='strength')
        today = today or new_york_today()
        for index, weight in enumerate(weights):
            day = today - timedelta(days=7 * (len(weights) - 1 - index))
            workout = Workout.objects.create(
                user=user, name='W', workout_day=day, date=datetime(day.year, day.month, day.day, 12, tzinfo=dt_timezone.utc))
            PerformedExercise.objects.create(workout=workout, exercise=lift, sets=3, reps_per_set=[5] * 3,
                                             weights_per_set=[weight] * 3, weight_unit='lb')

    def test_refuses_anonymous_and_normal_users(self):
        self.assertRedirects(self.client.get(PAGE), f'/admin/login/?next={PAGE}')
        self.client.force_login(self.other)
        self.assertRedirects(self.client.get(PAGE), f'/admin/login/?next={PAGE}')

    def test_shows_only_the_signed_in_users_history(self):
        self.log(self.staff, 'My Press', [100, 100, 100, 110])
        self.log(self.other, 'Their Press', [100, 100, 100, 110])
        self.client.force_login(self.staff)
        for query in ('', f'?user={self.other.pk}&user_id={self.other.pk}&username=someone'):
            response = self.client.get(PAGE + query)
            self.assertContains(response, 'My Press')
            self.assertContains(response, '+10%')
            self.assertNotContains(response, 'Their Press')

    def test_empty_history(self):
        self.client.force_login(self.staff)
        self.assertContains(self.client.get(PAGE), 'Log 3 sessions of a lift to see your strength here')

    def test_lists_what_was_left_out(self):
        self.log(self.staff, 'My Press', [100, 100, 100, 110])
        self.log(self.staff, 'My Fly', [30, 30])
        self.client.force_login(self.staff)
        self.assertContains(self.client.get(PAGE), 'My Fly: 2 of 3 sessions')

    def test_names_are_escaped(self):
        self.log(self.staff, '<script>x</script>', [100, 100, 100, 110])
        self.client.force_login(self.staff)
        self.assertNotContains(self.client.get(PAGE), '<script>x</script>')

    def test_one_query_per_group_however_many_lifts_and_fast(self):
        self.client.force_login(self.staff)
        self.log(self.staff, 'Lift 0', [100] * 20)
        # session, user, two for permissions, the user's last workout day, six groups
        with self.assertNumQueries(11):
            self.client.get(PAGE)
        for n in range(1, 10):
            self.log(self.staff, f'Lift {n}', [100 + i for i in range(50)])
        with self.assertNumQueries(11):
            started = time.perf_counter()
            self.client.get(PAGE)
            self.assertLess(time.perf_counter() - started, 1)

    def test_today_follows_a_user_who_is_a_day_ahead(self):
        tomorrow = new_york_today() + timedelta(days=1)
        self.assertEqual(page_today(self.staff), new_york_today())
        self.log(self.staff, 'My Press', [100], today=tomorrow)
        self.assertEqual(page_today(self.staff), tomorrow)

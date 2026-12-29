"""
The Session Glance of one workout: how it went against the user's earlier ones. Computed on the fly, nothing stored.
Only workouts up to this one (by Workout Day, then id) count, so a later workout never changes an older answer;
`areas` alone follow `today`, as the Areas card does.
"""
from collections import defaultdict

from django.db.models import Q
from rest_framework.exceptions import ValidationError

from ..models import PerformedExercise, convert_weight
from .muscle_balance_service import MUSCLE_GROUPS, trained_groups
from .records_service import compute_records, parse_today
from .set_goal_service import SetGoalService

GLANCE_POINTS = 6  # workouts in the volume bars and sessions in a lift's line, this workout included
SAME_WITHIN_PERCENT = 1  # an Est. 1RM this close to last time reads "same"


def required_today(raw):
    """The client's local date from `?today=`; 400 when it is missing or not a date."""
    today = parse_today(raw)
    if today is None:
        raise ValidationError({'today': 'Send your local date as YYYY-MM-DD.'})
    return today


def _up_to(workout, prefix='workout__'):
    """Rows of the workouts up to and including `workout`, in the order (workout_day, id)."""
    return Q(**{f'{prefix}workout_day__lt': workout.workout_day}) | Q(
        **{f'{prefix}workout_day': workout.workout_day, f'{prefix}id__lte': workout.id})


def _is_strength(row):
    return row.exercise.category != 'cardio'


class SessionGlanceService:
    @staticmethod
    def glance(user, workout, today):
        """`workout` must be `user`'s own. Queries: 3 plus the Areas card's, whatever the history size."""
        rows = list(workout.performed_exercises.select_related('exercise'))
        groups = trained_groups(rows)['main']
        return {
            'areas': SessionGlanceService._areas(user, groups, today),
            'volume': SessionGlanceService._volume(user, workout, groups),
            'lifts': SessionGlanceService._lifts(user, workout, [row for row in rows if _is_strength(row)]),
        }

    @staticmethod
    def _areas(user, groups, today):
        if not groups:
            return []
        cards = {card['muscle_group']: card for card in SetGoalService.overview(user, today)['groups']}
        facts = ('muscle_group', 'recent_sets', 'usual_sets', 'state', 'level', 'goal')
        return [{key: cards[group][key] for key in facts} for group in groups]

    @staticmethod
    def _volume(user, workout, groups):
        """This workout's volume against the same-kind workouts before it: those that trained exactly `groups`."""
        total = round(float(workout.total_volume or 0), 2)
        series = []
        if groups:
            trained = PerformedExercise.objects.filter(
                _up_to(workout), workout__user=user, sets__gt=0,
            ).exclude(exercise__category='cardio').values_list(
                'workout_id', 'workout__workout_day', 'workout__total_volume', 'exercise__muscle_group').distinct()
            groups_of, facts = defaultdict(set), {}
            for workout_id, day, volume, group in trained:
                if group in MUSCLE_GROUPS:  # as `trained_groups` does, so this workout is always of its own kind
                    groups_of[workout_id].add(group)
                facts[workout_id] = (day, workout_id, round(float(volume or 0), 2))
            same_kind = sorted(facts[workout_id] for workout_id, its in groups_of.items() if its == set(groups))
            series = [{'workout_id': workout_id, 'workout_day': day, 'total_volume': volume}
                      for day, workout_id, volume in same_kind[-GLANCE_POINTS:]]
        before = [point['total_volume'] for point in series if point['workout_id'] != workout.id]
        previous = before[-1] if before else None
        return {
            'total': total,
            'previous_total': previous,
            'change_pct': round((total - previous) / previous * 100) if previous else None,
            'series': series,
        }

    @staticmethod
    def _lifts(user, workout, strength_rows):
        """One entry per strength row, in workout order. One query for the history of all its exercises."""
        if not strength_rows:
            return []
        history = PerformedExercise.objects.filter(
            _up_to(workout), workout__user=user, exercise_id__in={row.exercise_id for row in strength_rows},
        ).select_related('workout', 'exercise').defer('exercise__instructions', 'exercise__images')
        rows_of = defaultdict(list)
        for row in history:
            rows_of[row.exercise_id].append(row)
        glance_of = {}
        for exercise_id, rows in rows_of.items():
            is_bodyweight = rows[0].exercise.body_weight_share is not None
            records = compute_records(rows, is_bodyweight=is_bodyweight, today=workout.workout_day)
            points = sorted(records['series'], key=lambda p: (p['workout_day'], p['workout_id']))
            is_best = any(pr['workout_id'] == workout.id for pr in records['prs'])
            glance_of[exercise_id] = (points, is_best)
        lifts = []
        for row in strength_rows:
            points, is_best = glance_of.get(row.exercise_id, ([], False))
            lifts.append({
                'performed_exercise_id': row.id,
                'exercise_id': row.exercise_id,
                'change': lift_change(points, workout.id, is_best, row.weight_unit or 'lb'),
                'series': lift_series(points, workout.id),
            })
        return lifts


def _change(kind, by=None, amount=None, unit=None):
    return {'kind': kind, 'by': by, 'amount': amount, 'unit': unit}


def lift_change(points, workout_id, is_best, unit):
    """
    This workout's best set of a lift against the latest session before it. `points`: the records series up to this
    workout, oldest first (best set: logged or added weight, load, reps). Amounts of weight are in `unit`.
    """
    earlier = [p for p in points if p['workout_id'] != workout_id]
    current = next((p for p in points if p['workout_id'] == workout_id), None)
    if not earlier:
        return _change('new')
    if current is None:  # no set with reps here: nothing to compare
        return _change('same')
    previous = earlier[-1]
    weight_diff = round(convert_weight(current['set']['weight_lb'] - previous['set']['weight_lb'], 'lb', unit), 1)
    reps_diff = current['set']['reps'] - previous['set']['reps']
    if weight_diff == 0:
        by, amount, by_unit = 'reps', reps_diff, 'reps'
    elif reps_diff == 0 or current['value'] is None or not previous['value']:
        by, amount, by_unit = 'weight', weight_diff, unit
    else:
        percent = (current['value'] - previous['value']) / previous['value'] * 100
        by, amount, by_unit = 'pct', (0 if abs(percent) <= SAME_WITHIN_PERCENT else round(percent)), None
    if amount == 0:
        return _change('best' if is_best else 'same')
    return _change('best' if is_best else 'up' if amount > 0 else 'lower', by, amount, by_unit)


def lift_series(points, workout_id):
    """
    The lift's last sessions ending with this workout, oldest first, as one kind of value: the Est. 1RM (lb) when
    every point has one, else the best set's load (lb) when it differs between them, else its reps.
    """
    if not points or points[-1]['workout_id'] != workout_id:
        return []
    shown = points[-GLANCE_POINTS:]
    if all(p['value'] is not None for p in shown):
        value = lambda p: p['value']
    elif len({p['set']['load_lb'] for p in shown}) > 1:
        value = lambda p: p['set']['load_lb']
    else:
        value = lambda p: p['set']['reps']
    return [{'workout_day': p['workout_day'], 'value': value(p)} for p in shown]

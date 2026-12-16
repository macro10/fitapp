"""Personal Records of one exercise for one user, computed on the fly (never stored).

Weights are compared and returned in lb (each row's `weight_unit` converted first, ADR 0002).
Workouts are ordered by (date, id); a workout's PR of a kind is its best of that kind strictly
beating the best of every workout before it, visibly: weights must differ at display precision
(0.1) in both lb and kg, cardio at its display precision in the entry's unit. No earlier value of that kind -> no PR (so an
exercise's first workout never produces one). Ties are not PRs.

Kinds: strength `heaviest` + `e1rm`; a Bodyweight Exercise `reps` (most reps in one set), `added` (heaviest
added weight, only rows with a Body Weight Used and added > 0) + `e1rm` (on load), never `heaviest`. Rows
without a Body Weight Used still count for `reps` and `e1rm` (on logged weight). Cardio `distance` + `pace`.
"""
from ..models import KG_PER_LB, PerformedExercise, to_lb
from .performed_exercise_service import body_weight_share, logged_weight, set_load_lb

E1RM_MAX_REPS = 12
KM_PER_UNIT = {'km': 1.0, 'mi': 1.609344}


def estimated_1rm(weight, reps):
    """Epley estimated 1RM of one set (same unit as `weight`); None when not eligible."""
    weight = float(weight or 0)
    reps = int(reps or 0)
    if weight <= 0 or reps < 1 or reps > E1RM_MAX_REPS:
        return None
    return weight if reps == 1 else weight * (1 + reps / 30)


def logged_sets(pe):
    """(reps, logged weight as entered, load in lb) of the logged sets (first `sets` entries)."""
    reps = list(pe.reps_per_set or [])
    n = pe.sets if pe.sets is not None else len(pe.weights_per_set or [])
    return [(reps[i] or 0, logged_weight(pe, i), set_load_lb(pe, i)) for i in range(min(n, len(reps)))]


def _round2(x):
    return round(x + 0.0, 2)


def beats_weight(cur_lb, prev_lb):
    """`cur_lb` > `prev_lb` as shown (0.1) in either Weight Unit, so a PR never reads '100 kg · prev 100 kg'."""
    return all(round(cur_lb * f, 1) > round(prev_lb * f, 1) for f in (1.0, KG_PER_LB))


class _WorkoutBests:
    """One workout's bests of this exercise across its performed exercise rows."""

    def __init__(self, workout):
        self.workout = workout
        # kind -> (value, tie break, set as entered): `heaviest` (lb), `reps` (most in one set), `added`
        # (heaviest added weight in lb, bodyweight rows with a Body Weight Used only)
        self.tops = {}
        self.e1rm = None  # {'value' (lb), 'weight', 'reps', 'weight_unit'}
        self.dist = None  # {'km', 'unit', 'distance'}
        self.pace = None  # {'spk' (sec per km), 'unit'}

    def _offer(self, kind, value, tie_break, logged):
        if kind not in self.tops or (value, tie_break) > self.tops[kind][:2]:
            self.tops[kind] = (value, tie_break, logged)

    def top(self, kind):
        """(value, set as entered) of `kind`; (None, None) without one."""
        value, _, logged = self.tops.get(kind, (None, None, None))
        return value, logged

    def add(self, pe):
        unit = pe.weight_unit or 'lb'
        share = body_weight_share(pe)
        for reps, weight, lb in logged_sets(pe):
            logged = {'weight': weight, 'reps': reps, 'weight_unit': unit}
            if lb > 0 and reps >= 1:
                self._offer('heaviest', lb, reps, logged)
            if reps >= 1:
                self._offer('reps', reps, lb, logged)
            added = to_lb(weight, unit)
            if share is not None and added > 0 and reps >= 1:
                self._offer('added', added, reps, logged)
            e = estimated_1rm(lb, reps)
            if e is not None and (self.e1rm is None or e > self.e1rm['value']):
                bw = pe.body_weight_used if share is not None else None
                self.e1rm = {'value': e, 'weight': weight, 'reps': reps, 'weight_unit': unit,
                             'body_weight_share': share,
                             'body_weight_used': float(bw) if bw is not None else None,
                             'body_weight_used_unit': pe.body_weight_used_unit if bw is not None else None}
        # Cardio entries count only with both a distance and a duration
        if pe.distance is not None and pe.distance_unit in KM_PER_UNIT and pe.distance > 0 and pe.duration_sec:
            km = float(pe.distance) * KM_PER_UNIT[pe.distance_unit]
            if self.dist is None or km > self.dist['km']:
                self.dist = {'km': km, 'unit': pe.distance_unit, 'distance': float(pe.distance)}
            spk = pe.duration_sec / km
            if self.pace is None or spk < self.pace['spk']:
                self.pace = {'spk': spk, 'unit': pe.distance_unit}


def _event(workout, kind, value, previous_best, unit, logged=None):
    """`logged`: the set that made the PR, as entered (None for cardio)."""
    return {
        'workout_id': workout.id,
        'date': workout.date,
        'workout_day': workout.workout_day,
        'kind': kind,
        'value': value,
        'previous_best': previous_best,
        'unit': unit,
        'set': logged,
    }


def compute_records(performed_exercises, is_cardio=False, is_bodyweight=False):
    """Records from one user's performed exercises of one exercise (any order)."""
    by_workout = {}
    for pe in performed_exercises:
        bests = by_workout.get(pe.workout_id)
        if bests is None:
            bests = by_workout[pe.workout_id] = _WorkoutBests(pe.workout)
        bests.add(pe)
    ordered = sorted(by_workout.values(), key=lambda b: (b.workout.date, b.workout.id))

    prs, series = [], []
    best_e1rm = None
    prev_heaviest = prev_reps = prev_added = prev_e1rm = prev_km = prev_spk = None
    for b in ordered:
        w = b.workout
        # Bodyweight: most reps, heaviest added weight (lb at 2 dp)
        reps, logged = b.top('reps')
        if is_bodyweight and reps is not None:
            if prev_reps is not None and reps > prev_reps:
                prs.append(_event(w, 'reps', reps, prev_reps, 'reps', logged))
            prev_reps = reps if prev_reps is None else max(prev_reps, reps)
        added, logged = b.top('added')
        if is_bodyweight and added is not None:
            cur = _round2(added)
            if prev_added is not None and beats_weight(cur, prev_added):
                prs.append(_event(w, 'added', cur, prev_added, 'lb', logged))
            prev_added = cur if prev_added is None else max(prev_added, cur)
        # Strength (lb at 2 dp)
        heaviest, logged = b.top('heaviest')
        if not is_bodyweight and heaviest is not None:
            cur = _round2(heaviest)
            if prev_heaviest is not None and beats_weight(cur, prev_heaviest):
                prs.append(_event(w, 'heaviest', cur, prev_heaviest, 'lb', logged))
            prev_heaviest = cur if prev_heaviest is None else max(prev_heaviest, cur)
        if b.e1rm is not None:
            cur = _round2(b.e1rm['value'])
            if prev_e1rm is not None and beats_weight(cur, prev_e1rm):
                logged = {key: b.e1rm[key] for key in ('weight', 'reps', 'weight_unit')}
                prs.append(_event(w, 'e1rm', cur, prev_e1rm, 'lb', logged))
            prev_e1rm = cur if prev_e1rm is None else max(prev_e1rm, cur)
            if best_e1rm is None or cur > best_e1rm['value']:
                best_e1rm = {
                    'value': cur,
                    'unit': 'lb',
                    'set': {'weight': b.e1rm['weight'], 'reps': b.e1rm['reps'],
                            'weight_unit': b.e1rm['weight_unit'],
                            'body_weight_share': b.e1rm['body_weight_share'],
                            'body_weight_used': b.e1rm['body_weight_used'],
                            'body_weight_used_unit': b.e1rm['body_weight_used_unit']},
                    'workout_id': w.id,
                    'date': w.date,
                    'workout_day': w.workout_day,
                }
        # Cardio: compared at display precision in the unit of this workout's best entry
        # (distance 2 dp, pace whole seconds per unit)
        if b.dist is not None:
            if prev_km is not None:
                unit = b.dist['unit']
                cur = _round2(b.dist['distance'])
                prev = _round2(prev_km / KM_PER_UNIT[unit])
                if cur > prev:
                    prs.append(_event(w, 'distance', cur, prev, unit))
            prev_km = b.dist['km'] if prev_km is None else max(prev_km, b.dist['km'])
        if b.pace is not None:
            if prev_spk is not None:
                unit = b.pace['unit']
                cur = round(b.pace['spk'] * KM_PER_UNIT[unit])
                prev = round(prev_spk * KM_PER_UNIT[unit])
                if cur < prev:
                    prs.append(_event(w, 'pace', cur, prev, unit))
            prev_spk = b.pace['spk'] if prev_spk is None else min(prev_spk, b.pace['spk'])
        # Chart series: best est. 1RM (lb) for strength, longest distance (km) for cardio
        if is_cardio:
            if b.dist is not None:
                series.append({'workout_id': w.id, 'date': w.date, 'workout_day': w.workout_day,
                               'value': _round2(b.dist['km'])})
        elif b.e1rm is not None:
            series.append({'workout_id': w.id, 'date': w.date, 'workout_day': w.workout_day,
                           'value': _round2(b.e1rm['value'])})

    return {
        'best_e1rm': best_e1rm,
        'prs': prs,
        'series': series,
        'series_unit': 'km' if is_cardio else 'lb',
    }


def exercise_records(exercise, rows):
    """`compute_records` with the kinds that fit `exercise`."""
    is_cardio = exercise.category == 'cardio'
    return compute_records(rows, is_cardio=is_cardio,
                           is_bodyweight=not is_cardio and exercise.body_weight_share is not None)


class RecordsService:
    @staticmethod
    def get_exercise_records(user, exercise):
        rows = (
            PerformedExercise.objects.filter(workout__user=user, exercise_id=exercise.id)
            .select_related('workout', 'exercise')
        )
        return {'exercise_id': exercise.id, **exercise_records(exercise, rows)}

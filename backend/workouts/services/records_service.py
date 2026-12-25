"""Personal Records of one exercise for one user, computed on the fly (never stored).

Weights are compared and returned in lb (each row's `weight_unit` converted first, ADR 0002).
Workouts are ordered by (date, id); a workout's PR of a kind is its best of that kind strictly
beating the best of every workout before it, visibly: weights must differ at display precision
(0.1) in both lb and kg, cardio at its display precision in the entry's unit. No earlier value of that kind -> no PR (so an
exercise's first workout never produces one). Ties are not PRs.

Each PR names the set that made it: `performed_exercise_id` + `set_index` (0-based in that row's
reps_per_set/weights_per_set; equal values -> the earliest set, rows by id); cardio kinds are row-wide: set_index null.

Kinds: strength `heaviest` + `e1rm`; a Bodyweight Exercise `reps` (most reps in one set), `added` (heaviest
added weight, only rows with a Body Weight Used and added > 0) + `e1rm` (on load), never `heaviest`. Rows
without a Body Weight Used still count for `reps` and `e1rm` (on logged weight). Cardio `distance` + `pace`.
"""
from datetime import date, timedelta

from django.utils import timezone
from django.utils.dateparse import parse_date

from ..models import FALLBACK_ZONE, KG_PER_LB, PerformedExercise, to_lb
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
        self.heaviest = None  # lb
        self.reps = None  # most reps in one set
        self.added = None  # heaviest added weight (lb), bodyweight rows with a Body Weight Used only
        self.at = {}  # kind -> (performed_exercise_id, set_index) of the set behind that best
        self.e1rm = None  # {'value' (lb), 'weight', 'reps', 'weight_unit'}
        self.best_set = None  # the real best set: highest load (lb), then most reps; with or without an Est. 1RM
        self.dist = None  # {'km', 'unit', 'distance'}
        self.pace = None  # {'spk' (sec per km), 'unit'}

    def add(self, pe):
        unit = pe.weight_unit or 'lb'
        share = body_weight_share(pe)
        for i, (reps, weight, lb) in enumerate(logged_sets(pe)):
            if lb > 0 and reps >= 1 and (self.heaviest is None or lb > self.heaviest):
                self.heaviest = lb
                self.at['heaviest'] = (pe.id, i)
            if reps >= 1 and (self.reps is None or reps > self.reps):
                self.reps = reps
                self.at['reps'] = (pe.id, i)
            if reps >= 1 and (self.best_set is None or (lb, reps) > (self.best_set['load'], self.best_set['reps'])):
                self.best_set = {'load': lb, 'weight': weight, 'weight_unit': unit, 'reps': reps}
            added = to_lb(weight, unit)
            if share is not None and added > 0 and reps >= 1 and (self.added is None or added > self.added):
                self.added = added
                self.at['added'] = (pe.id, i)
            e = estimated_1rm(lb, reps)
            if e is not None and (self.e1rm is None or e > self.e1rm['value']):
                self.at['e1rm'] = (pe.id, i)
                bw = pe.body_weight_used if share is not None else None
                self.e1rm = {'value': e, 'load': lb, 'weight': weight, 'reps': reps, 'weight_unit': unit,
                             'body_weight_share': share,
                             'body_weight_used': float(bw) if bw is not None else None,
                             'body_weight_used_unit': pe.body_weight_used_unit if bw is not None else None}
        # Cardio entries count only with both a distance and a duration
        if pe.distance is not None and pe.distance_unit in KM_PER_UNIT and pe.distance > 0 and pe.duration_sec:
            km = float(pe.distance) * KM_PER_UNIT[pe.distance_unit]
            if self.dist is None or km > self.dist['km']:
                self.dist = {'km': km, 'unit': pe.distance_unit, 'distance': float(pe.distance)}
                self.at['distance'] = (pe.id, None)
            spk = pe.duration_sec / km
            if self.pace is None or spk < self.pace['spk']:
                self.pace = {'spk': spk, 'unit': pe.distance_unit}
                self.at['pace'] = (pe.id, None)


def _event(bests, kind, value, previous_best, unit):
    workout = bests.workout
    performed_exercise_id, set_index = bests.at[kind]
    return {
        'workout_id': workout.id,
        'date': workout.date,
        'workout_day': workout.workout_day,
        'kind': kind,
        'value': value,
        'previous_best': previous_best,
        'unit': unit,
        'performed_exercise_id': performed_exercise_id,
        'set_index': set_index,
    }


def best_set_of(performed_exercises):
    """The real best set of one workout's rows of one exercise, as entered: highest load, then most reps (as the
    series' best set). `{weight, weight_unit, reps, uses_body_weight}`: `uses_body_weight` = a Bodyweight Exercise
    (with or without a Body Weight Used), `weight` is then the added weight; rows with a Body Weight Used count
    their share of it in the load. None without a set with reps."""
    best = None
    for pe in sorted(performed_exercises, key=lambda row: row.id):
        bests = _WorkoutBests(pe.workout)
        bests.add(pe)
        candidate = bests.best_set
        if candidate and (best is None or (candidate['load'], candidate['reps']) > (best['load'], best['reps'])):
            best = {**candidate, 'uses_body_weight': pe.exercise.body_weight_share is not None}
    return best and {key: best[key] for key in ('weight', 'weight_unit', 'reps', 'uses_body_weight')}


def _e1rm_set(best):
    """The real set behind a workout's best estimated 1RM, as entered."""
    return {key: best[key] for key in ('weight', 'reps', 'weight_unit', 'body_weight_share',
                                       'body_weight_used', 'body_weight_used_unit')}


def _series_set(best):
    """A chart point's best set in lb: the logged (added) weight and its load (share of body weight + added)."""
    return {'weight_lb': _round2(to_lb(best['weight'], best['weight_unit'])),
            'load_lb': _round2(best['load']), 'reps': best['reps']}


CURRENT_E1RM_DAYS = 90


def new_york_today():
    return timezone.now().astimezone(FALLBACK_ZONE).date()


TODAY_MIN, TODAY_MAX = date(2000, 1, 1), date(2100, 12, 31)


def parse_today(raw):
    """
    The client's local date from `?today=`. None (the caller then uses New York's date) when it is
    missing, not a date, or outside 2000-2100: date arithmetic must never overflow on it.
    """
    try:
        today = parse_date(raw or '')
    except ValueError:
        return None
    return today if today and TODAY_MIN <= today <= TODAY_MAX else None


def current_e1rm(e1rms, today):
    """
    Current Est. 1RM from per-workout bests in workout order: the best among workouts whose
    workout_day lies in the 90 days ending `today` (today and the 89 days before it; basis "recent"),
    the newest of equal bests; else the latest workout's (basis "latest"). None without any.
    A workout_day one day after `today` still counts: the client can be a day ahead of the date
    the server knows.
    """
    if not e1rms:
        return None
    since = today - timedelta(days=CURRENT_E1RM_DAYS - 1)
    until = today + timedelta(days=1)
    recent = [e for e in e1rms if e['workout_day'] and since <= e['workout_day'] <= until]
    if recent:
        return {**max(reversed(recent), key=lambda e: e['value']), 'basis': 'recent'}
    return {**e1rms[-1], 'basis': 'latest'}


def compute_records(performed_exercises, is_cardio=False, is_bodyweight=False, today=None):
    """
    Records from one user's performed exercises of one exercise (any order). `today` (the client's
    local date, default New York's) decides the Current Est. 1RM.
    """
    by_workout = {}
    for pe in sorted(performed_exercises, key=lambda row: row.id):
        bests = by_workout.get(pe.workout_id)
        if bests is None:
            bests = by_workout[pe.workout_id] = _WorkoutBests(pe.workout)
        bests.add(pe)
    ordered = sorted(by_workout.values(), key=lambda b: (b.workout.date, b.workout.id))

    prs, series, e1rms = [], [], []
    best_e1rm = None
    prev_heaviest = prev_reps = prev_added = prev_e1rm = prev_km = prev_spk = None
    for b in ordered:
        w = b.workout
        # Bodyweight: most reps, heaviest added weight (lb at 2 dp)
        if is_bodyweight and b.reps is not None:
            if prev_reps is not None and b.reps > prev_reps:
                prs.append(_event(b, 'reps', b.reps, prev_reps, 'reps'))
            prev_reps = b.reps if prev_reps is None else max(prev_reps, b.reps)
        if is_bodyweight and b.added is not None:
            cur = _round2(b.added)
            if prev_added is not None and beats_weight(cur, prev_added):
                prs.append(_event(b, 'added', cur, prev_added, 'lb'))
            prev_added = cur if prev_added is None else max(prev_added, cur)
        # Strength (lb at 2 dp)
        if not is_bodyweight and b.heaviest is not None:
            cur = _round2(b.heaviest)
            if prev_heaviest is not None and beats_weight(cur, prev_heaviest):
                prs.append(_event(b, 'heaviest', cur, prev_heaviest, 'lb'))
            prev_heaviest = cur if prev_heaviest is None else max(prev_heaviest, cur)
        if b.e1rm is not None:
            cur = _round2(b.e1rm['value'])
            if prev_e1rm is not None and beats_weight(cur, prev_e1rm):
                prs.append({**_event(b, 'e1rm', cur, prev_e1rm, 'lb'), 'set': _e1rm_set(b.e1rm)})
            prev_e1rm = cur if prev_e1rm is None else max(prev_e1rm, cur)
            e1rms.append({
                'value': cur,
                'unit': 'lb',
                'set': _e1rm_set(b.e1rm),
                'workout_id': w.id,
                'date': w.date,
                'workout_day': w.workout_day,
            })
            if best_e1rm is None or cur > best_e1rm['value']:
                best_e1rm = e1rms[-1]
        # Cardio: compared at display precision in the unit of this workout's best entry
        # (distance 2 dp, pace whole seconds per unit)
        if b.dist is not None:
            if prev_km is not None:
                unit = b.dist['unit']
                cur = _round2(b.dist['distance'])
                prev = _round2(prev_km / KM_PER_UNIT[unit])
                if cur > prev:
                    prs.append(_event(b, 'distance', cur, prev, unit))
            prev_km = b.dist['km'] if prev_km is None else max(prev_km, b.dist['km'])
        if b.pace is not None:
            if prev_spk is not None:
                unit = b.pace['unit']
                cur = round(b.pace['spk'] * KM_PER_UNIT[unit])
                prev = round(prev_spk * KM_PER_UNIT[unit])
                if cur < prev:
                    prs.append(_event(b, 'pace', cur, prev, unit))
            prev_spk = b.pace['spk'] if prev_spk is None else min(prev_spk, b.pace['spk'])
        # Chart series: one point per workout that logged the exercise. Strength: the best set, and the best
        # Est. 1RM (lb) as value, null when no set has one (over 12 reps, no load). Cardio: longest distance (km) or null.
        point = {'workout_id': w.id, 'date': w.date, 'workout_day': w.workout_day}
        if is_cardio:
            series.append({**point, 'value': _round2(b.dist['km']) if b.dist is not None else None})
        elif b.best_set is not None:
            series.append({**point, 'value': _round2(b.e1rm['value']) if b.e1rm is not None else None,
                           'set': _series_set(b.best_set)})
    return {
        'best_e1rm': best_e1rm,
        'current_e1rm': current_e1rm(e1rms, today or new_york_today()),
        'prs': prs,
        'series': series,
        'series_unit': 'km' if is_cardio else 'lb',
    }


class RecordsService:
    @staticmethod
    def get_exercise_records(user, exercise, today=None):
        rows = (
            PerformedExercise.objects.filter(workout__user=user, exercise_id=exercise.id)
            .select_related('workout', 'exercise')
        )
        is_cardio = exercise.category == 'cardio'
        result = compute_records(rows, is_cardio=is_cardio,
                                 is_bodyweight=not is_cardio and exercise.body_weight_share is not None,
                                 today=today)
        return {'exercise_id': exercise.id, **result}

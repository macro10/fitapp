"""What the staff page /admin/strength-check/ shows: the Strength Score of the signed-in user's own history, per muscle
group and period, in three variants, with what looks wrong flagged."""
from collections import defaultdict
from datetime import timedelta

from django.db.models import Max

from .models import Exercise, Workout
from .services.lift_trend_service import LINE_DAYS, lift_trend
from .services.records_service import compute_records, new_york_today
from .services.strength_score_service import MIN_WORKOUTS, OLD_DAYS, Lift, group_rows, strength_score

PERIODS = [('3M', 84), ('6M', 182), ('1Y', 364)]
JUMP_POINTS = 5
LINE_WIDTH, LINE_HEIGHT = 120, 32


def page_today(user):
    """The page has no client date: New York's, or the user's last Workout Day when they are a day ahead of it."""
    today = new_york_today()
    last = Workout.objects.filter(user=user, workout_day__lte=today + timedelta(days=1)).aggregate(
        last=Max('workout_day'))['last']
    return max(today, last or today)


def percent_text(value):
    whole = round(value)
    return f'{whole:+d}%' if whole else '0%'


def set_text(best_set, is_bodyweight):
    """'175 lb x 3', 'BW x 10', 'BW + 25 lb x 8' or, without any weight, '12 reps'."""
    weight, reps = best_set['weight'], best_set['reps']
    logged = f"{weight:g} {best_set['weight_unit'] or 'lb'}" if weight else ''
    if is_bodyweight:
        return f'BW + {logged} x {reps}' if logged else f'BW x {reps}'
    return f'{logged} x {reps}' if logged else f'{reps} reps'


def jumps_of(line):
    """Changes of more than 5 points from one training day of the group to the next."""
    return [
        {'from': before['day'], 'to': after['day'], 'points': points, 'points_text': f'{points:+.1f}', 'lift': after['mover']}
        for before, after in zip(line, line[1:])
        if abs(points := round(after['score'] - before['score'], 1)) > JUMP_POINTS
    ]


def draw(results, start, today):
    """SVG polyline points of each result's line, all on one scale, held until `today`; '' without a line."""
    scores = [point['score'] for result in results for point in result['line']]
    low, high = min(scores, default=0), max(scores, default=0)
    spread = max(high - low, 1)

    def position(day, score):
        x = (day - start).days / (today - start).days * LINE_WIDTH
        return f'{x:.1f},{LINE_HEIGHT - 2 - (score - low) / spread * (LINE_HEIGHT - 4):.1f}'

    return [
        ' '.join([position(point['day'], point['score']) for point in result['line']]
                 + [position(today, point['score']) for point in result['line'][-1:]])
        for result in results
    ]


def left_out_reason(lift, today):
    """Why a lift does not count today."""
    if lift.is_old(today):
        done = lift.sets_between(today - timedelta(days=OLD_DAYS), today)
        return 'no session in 8 weeks that can be compared' if done else 'not done for 8 weeks'
    step = lift.step_at(today)
    sessions = step.workouts if step else 0
    reason = f'{sessions} of {MIN_WORKOUTS} sessions'
    if sessions < len(lift.steps):
        return f'{reason} since a long break'
    return f'{reason} that can be compared' if sessions < lift.logged_workouts else reason


def by_name(rows):
    return sorted(rows, key=lambda row: row['name'].lower())


def lift_rows(result, trends):
    """The lifts that make the score."""
    rows = []
    for lift in result['counted']:
        entry, trend = result['changes'][lift.exercise.id], trends[lift.exercise.id]
        change = round(entry['change'])
        is_bodyweight = lift.exercise.body_weight_share is not None
        rows.append({
            'name': lift.exercise.name,
            'start': set_text(entry['start'].best_set, is_bodyweight),
            'now': set_text(entry['now'].best_set, is_bodyweight),
            'change': percent_text(entry['change']),
            'trend': trend,
            'disagrees': (change > 0 and trend == 'falling') or (change < 0 and trend == 'rising'),
        })
    return by_name(rows)


def left_out_rows(lifts, start, today):
    """The lifts done in the period, or counted at its start, that do not count today."""
    return by_name(
        {'name': lift.exercise.name, 'reason': left_out_reason(lift, today)} for lift in lifts
        if not lift.counts(today) and (lift.counts(start) or lift.sets_between(start, today)))


def trend_of(rows, today):
    recent = [row for row in rows if row.workout.workout_day > today - timedelta(days=LINE_DAYS)]
    series = compute_records(recent, today=today)['series']
    return lift_trend([point for point in series if point['value'] is not None], today)


def group_periods(rows, today):
    """The periods of one muscle group from its performed exercises."""
    rows_of = defaultdict(list)
    for row in rows:
        rows_of[row.exercise_id].append(row)
    lifts = [Lift(one_lift) for one_lift in rows_of.values()]
    short_set_lifts = [Lift(one_lift, max_reps=12) for one_lift in rows_of.values()]
    trends = {exercise_id: trend_of(one_lift, today) for exercise_id, one_lift in rows_of.items()}

    periods = []
    for label, days in PERIODS:
        start = today - timedelta(days=days)
        results = [
            ('Plain mean', strength_score(lifts, start, today)),
            ('By sets', strength_score(lifts, start, today, by_sets=True)),
            ('12 reps or fewer', strength_score(short_set_lifts, start, today)),
        ]
        lines = draw([result for _, result in results], start, today)
        plain = results[0][1]
        shown_lifts = lift_rows(plain, trends)
        variants = [{
            'name': name,
            'score_text': None if result['score'] is None else percent_text(result['score']),
            'lift_count': len(result['counted']),
            'line': line,
            'jumps': jumps_of(result['line']),
        } for (name, result), line in zip(results, lines)]
        periods.append({
            'label': label,
            'since': plain['line'][0]['day'] if plain['line'] else None,
            'variants': variants,
            'lifts': shown_lifts,
            'left_out': left_out_rows(lifts, start, today),
            'flag_count': len(variants[0]['jumps']) + sum(lift['disagrees'] for lift in shown_lifts),
        })
    return periods


def build_check(user):
    today = page_today(user)
    return {
        'today': today,
        'period_labels': [label for label, _ in PERIODS],
        'line_width': LINE_WIDTH,
        'line_height': LINE_HEIGHT,
        'groups': [{'label': label, 'periods': group_periods(group_rows(user, group, today), today)}
                   for group, label in Exercise.MUSCLE_GROUPS],
    }

"""The facts behind one muscle group of the Muscle balance card, for its Area page. Computed on the fly."""
from collections import defaultdict
from datetime import timedelta

from ..models import to_lb
from .lift_trend_service import lift_trend
from .muscle_balance_service import RECENT_DAYS, sets_per_window, strength_rows
from .performed_exercise_service import body_weight_share, logged_weight
from .records_service import beats_weight, best_set_of, compute_records
from .set_goal_service import SetGoalService
from .strength_score_service import MAX_REPS, Lift, group_rows, strength_score

WEEKLY_SETS_WEEKS = 12  # windows of 7 days on the Area page, the last 7 days included
AREA_WEEKS = 8  # of those, in the old `weeks`
AREA_SESSIONS = 20  # sessions listed on the Area page, newest first
AREA_LIFT_WEEKS = 26  # a lift done in the last 6 months is listed on the Area page
OLD_LIFT_WEEKS = 8  # last done this long ago or longer: the row says since when, not a Lift Trend
SAME_WITHIN_PERCENT = 2  # the last session against the one before: this close reads "about the same"
PERIODS = {'3m': 84, '6m': 182, '1y': 364}  # days
REP_RANGES = (('1-3', 1, 3), ('4-6', 4, 6), ('7-9', 7, 9), ('10-12', 10, 12), ('13+', 13, None))
RECENT_RECORD_DAYS = 30  # today included


def real_set(row, reps, weight):
    """One logged set as entered; `weight` of a Bodyweight Exercise is the added weight."""
    used = body_weight_share(row) is not None
    return {
        'weight': weight,
        'reps': reps,
        'weight_unit': row.weight_unit or 'lb',
        'uses_body_weight': row.exercise.body_weight_share is not None,
        'body_weight_used': float(row.body_weight_used) if used else None,
        'body_weight_used_unit': row.body_weight_used_unit if used else None,
        'workout_day': row.workout.workout_day,
    }


def set_of(step):
    return real_set(step.row, step.best_set['reps'], step.best_set['weight'])


def _reps_factor(step):
    return 1 + min(step.best_set['reps'], MAX_REPS) / 30


def _logged_lb(step):
    return to_lb(step.best_set['weight'], step.row.weight_unit)


def _same_weight(a, b):
    return abs(_logged_lb(a) - _logged_lb(b)) < 0.05


def scale_of(then, now, steps):
    """
    What the line of a lift (through `steps`) is drawn in: 'reps' when only the reps moved (or nothing is loaded),
    'load' (share of body weight + added) for a Bodyweight Exercise with a Body Weight Used, else 'weight'.
    The level counts reps up to 30 only: 35 -> 45 reps is no change, but still drawn in reps. Beyond 30, a set with
    another weight has no fair place between real rep counts, so with one on the line it isn't drawn in reps.
    """
    with_body = body_weight_share(now.row) is not None
    if not with_body and not _logged_lb(now):
        return 'reps'
    more_reps = now.best_set['reps'] - then.best_set['reps']
    change = round(now.level / then.level - 1, 4)  # as served: 50 lb and 22.68 kg are no change
    if _same_weight(then, now) and more_reps and more_reps * change >= 0:
        capped = max(then.best_set['reps'], now.best_set['reps']) > MAX_REPS
        if not capped or all(_same_weight(step, now) for step in steps):
            return 'reps'
    return 'load' if with_body else 'weight'


def scale_value(step, now, scale):
    """
    The height of a point: its level as the weight (lb) for the reps of the `now` set, or as the reps at its weight. So
    the line always goes the way of the change, and a set with the same reps (or weight) as `now` sits at its own number.
    """
    if scale != 'reps':
        return round(step.level / _reps_factor(now), 2)
    if _same_weight(step, now):
        return step.best_set['reps']
    return round(max(0, (step.level / now.level * _reps_factor(now) - 1) * 30), 2)


def best_by_reps(comparable, today):
    """
    From the comparable sets of a lift: per range of reps the heaviest real set ever (highest load, then most reps,
    then the oldest). `record`: it was logged in the last 30 days and visibly beat the workouts before it in that
    range; as with Personal Records the first one and a tie are none. A lift without any load is compared by reps.
    """
    def order(row):
        return row.workout.workout_day, row.workout.date, row.workout.id

    sets = sorted(comparable, key=lambda entry: (order(entry[0]), entry[0].id))
    result = []
    for name, low, high in REP_RANGES:
        in_range = [entry for entry in sets if entry[1] >= low and (high is None or entry[1] <= high)]
        if not in_range:
            result.append({'reps': name, 'set': None, 'record': False})
            continue
        row, reps, weight, load = max(in_range, key=lambda entry: (entry[3], entry[1]))
        record = False
        if row.workout.workout_day > today - timedelta(days=RECENT_RECORD_DAYS):
            before = [entry for entry in in_range if order(entry[0]) < order(row)]
            if before:
                unloaded = not weight and body_weight_share(row) is None
                record = (reps > max(entry[1] for entry in before) if unloaded
                          else beats_weight(load, max(entry[3] for entry in before)))
        result.append({'reps': name, 'set': real_set(row, reps, weight), 'record': record})
    return result


class GroupHistory:
    """The user's rows of a group up to `today` by exercise (one query), and each exercise's records, computed once."""

    def __init__(self, user, group, today):
        self.today = today
        self.rows_of = defaultdict(list)
        for row in group_rows(user, group, today):
            self.rows_of[row.exercise_id].append(row)
        self._records = {}

    def records(self, exercise_id):
        if exercise_id not in self._records:
            rows = self.rows_of[exercise_id]
            self._records[exercise_id] = compute_records(
                rows, is_bodyweight=rows[0].exercise.body_weight_share is not None, today=self.today)
        return self._records[exercise_id]


class MuscleGroupService:
    @staticmethod
    def area(user, group, today):
        """
        The Area page: the group's Weekly Sets against its Set Goal, both as in the Muscle balance answer, and the
        strength of its lifts.
        """
        card = next(row for row in SetGoalService.overview(user, today)['groups'] if row['muscle_group'] == group)
        weekly_sets = MuscleGroupService.weekly_sets(user, card, today)
        sessions, sessions_total = MuscleGroupService.sessions(user, group, today)
        history = GroupHistory(user, group, today)
        return {
            'muscle_group': group,
            'weekly_sets': weekly_sets,
            'strength': MuscleGroupService.strength(history, today),
            # All below is only for pages still open from the previous release; it can go in the release after this one
            'state': card['state'],
            'recent_sets': card['recent_sets'],
            'usual_sets': card['usual_sets'],
            'weeks': [{'ends_on': week['ends_on'], 'sets': week['sets']} for week in weekly_sets['weeks'][-AREA_WEEKS:]],
            'sessions': sessions,
            'sessions_total': sessions_total,
            'last_vs_previous': MuscleGroupService.last_vs_previous(sessions),
            'lifts': MuscleGroupService.lifts(history, today),
        }

    @staticmethod
    def weekly_sets(user, card, today):
        """
        The last 12 windows of 7 days, oldest first; the last one ends on `today` (= the card's recent_sets). `met`:
        how many reached the goal the group has now, None when it is Off. `card`: the group in SetGoalService.overview.
        """
        weeks = []
        for i, sets in enumerate(sets_per_window(user, today, WEEKLY_SETS_WEEKS)[card['muscle_group']]):
            ends_on = today - timedelta(weeks=WEEKLY_SETS_WEEKS - 1 - i)
            weeks.append({'starts_on': ends_on - timedelta(days=RECENT_DAYS - 1), 'ends_on': ends_on, 'sets': sets})
        goal = card['goal']
        return {
            'level': card['level'],
            'goal': goal,
            'weeks': weeks,
            'met': None if goal is None else sum(week['sets'] >= goal for week in weeks),
        }

    @staticmethod
    def strength(history, today):
        """
        Every lift of the group in real logged sets, for all PERIODS at once: counted ones, then new, then older, each
        most recently done first. Levels, baselines and which lifts count come from strength_score_service.
        """
        lifts = [MuscleGroupService._strength_lift(history, exercise_id, today) for exercise_id in history.rows_of]
        lifts = sorted((lift for lift in lifts if lift), key=lambda lift: (lift['name'], lift['exercise_id']))
        lifts.sort(key=lambda lift: lift['last_day'], reverse=True)
        lifts.sort(key=lambda lift: ('counted', 'new', 'older').index(lift['status']))
        # The main lift is one that counts; without any, the first listed, so the page always has one to open on
        counted = [lift for lift in lifts if lift['status'] == 'counted']
        main = {period: max(counted, key=lambda lift: lift['periods'][period]['sessions'])['exercise_id']
                if counted else lifts[0]['exercise_id'] if lifts else None for period in PERIODS}
        return {'main_lift': main, 'lifts': lifts}

    @staticmethod
    def _strength_lift(history, exercise_id, today):
        lift = Lift(history.rows_of[exercise_id])
        now = lift.step_at(today)
        if now is None:  # no set that can be compared
            return None
        exercise = lift.exercise
        status = 'older' if lift.is_old(today) else 'counted' if lift.counts(today) else 'new'
        places, periods = {}, None  # places: a set behind a level -> its place in `sets`
        if status == 'counted':
            record_sets = {(pr['performed_exercise_id'], pr['set_index']) for pr in history.records(exercise_id)['prs']}
            periods = {name: MuscleGroupService._strength_period(lift, today - timedelta(days=days), today,
                                                                 record_sets, places)
                       for name, days in PERIODS.items()}
        return {
            'exercise_id': exercise.id,
            'name': exercise.name,
            'body_weight_share': exercise.body_weight_share,
            'status': status,
            'sessions': len(lift.steps),
            'last_day': now.day,
            'best_set': set_of(now),
            'best_by_reps': best_by_reps(lift.comparable, today),
            'sets': [real_set(*shown) for shown in places],
            'periods': periods,
        }

    @staticmethod
    def _strength_period(lift, start, today, record_sets, places):
        """One lift in one period. Its points name their set by its place in `places`, which this fills."""
        score = strength_score([lift], start, today)
        change = score['changes'][lift.exercise.id]
        then, now = change['start'], change['now']
        steps = [(point['day'], lift.step_at(point['day'])) for point in score['line']]
        scale = scale_of(then, now, [step for _, step in steps])

        def is_record(step):
            shown = step.best_set['reps'], step.best_set['weight']
            return any((step.row.id, i) in record_sets and (reps, logged_weight(step.row, i)) == shown
                       for i, reps in enumerate(step.row.reps_per_set))

        points = []
        for day, step in steps:
            shown = step.row, step.best_set['reps'], step.best_set['weight']
            points.append({'day': day, 'set': places.setdefault(shown, len(places)), 'value': scale_value(step, now, scale),
                           'record': step.row.workout.workout_day == day and is_record(step)})
        return {
            'then': set_of(then),
            'now': set_of(now),
            'change': round(change['change'] / 100, 4) + 0.0,
            'sessions': sum(start < step.day <= today for step in lift.steps),
            'scale': scale,
            'points': points,
        }

    @staticmethod
    def lifts(history, today):
        """
        The Area lifts: the group's strength exercises done in the last 26 weeks, most recently done first. Each
        with the best set of its latest session (as entered) and its Lift Trend, or 'old' when it was last done 8 weeks
        ago or longer.
        """
        lifts = []
        for exercise_id, exercise_rows in history.rows_of.items():
            exercise = exercise_rows[0].exercise
            latest = max((row.workout for row in exercise_rows), key=lambda w: (w.workout_day, w.date, w.id))
            if latest.workout_day <= today - timedelta(weeks=AREA_LIFT_WEEKS):
                continue
            if latest.workout_day <= today - timedelta(weeks=OLD_LIFT_WEEKS):
                trend = 'old'
            else:
                series = history.records(exercise_id)['series']
                trend = lift_trend([p for p in series if p['value'] is not None], today)
            lifts.append({
                'exercise_id': exercise.id,
                'name': exercise.name,
                'is_custom': exercise.is_custom,
                'best_set': best_set_of(row for row in exercise_rows if row.workout_id == latest.id),
                'last_done': latest.workout_day,
                'trend': trend,
            })
        return sorted(sorted(lifts, key=lambda lift: lift['name']), key=lambda lift: lift['last_done'], reverse=True)

    @staticmethod
    def sessions(user, group, today):
        """
        The newest Area sessions and how many there are: the workouts with a strength exercise of `group`, by
        Workout Day, each with the volume (lb) of only that group's rows, counted as in `total_volume`.
        """
        from ..analytics import workout_volume_lb
        rows = strength_rows(user, today).filter(exercise__muscle_group=group)
        workouts = sorted(set(rows.values_list('workout__workout_day', 'workout_id')), reverse=True)
        listed = [workout_id for _, workout_id in workouts[:AREA_SESSIONS]]
        rows_of = {workout_id: [] for workout_id in listed}
        for row in rows.filter(workout_id__in=listed).select_related('exercise', 'workout'):
            rows_of[row.workout_id].append(row)
        return [{
            'workout_id': workout_id,
            'workout_day': group_rows[0].workout.workout_day,
            'name': group_rows[0].workout.name,
            'area_volume': workout_volume_lb(group_rows),
        } for workout_id, group_rows in rows_of.items()], len(workouts)

    @staticmethod
    def last_vs_previous(sessions):
        """The newest session's area volume against the one before, in whole percent; None when there is nothing to compare."""
        if len(sessions) < 2 or not sessions[1]['area_volume']:
            return None
        last, previous = sessions[0]['area_volume'], sessions[1]['area_volume']
        percent = int(abs(last - previous) / previous * 100 + 0.5)
        if percent <= SAME_WITHIN_PERCENT:
            direction = 'same'
        else:
            direction = 'more' if last > previous else 'less'
        return {'direction': direction, 'percent': percent}

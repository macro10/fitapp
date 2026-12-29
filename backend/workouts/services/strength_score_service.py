"""Strength Score of one muscle group: how much stronger its lifts are than at the start of a period, in percent.
Pure functions over one user's performed exercises; an estimate, private, never stored.

- A workout's value of a lift = its best set by load x (1 + reps / 30), reps capped at 30.
- The lift's level on a day = its best value in the 28 days up to its last workout, so one light day is no drop.
- A lift counts from its 3rd workout until 8 weeks after its last one; after such a break it needs 3 workouts again.
- Its change is measured from its level at the start of the period, or from the first day it counts; 0 before that.
- Only the lifts that count today make the score and its whole line: on any day the mean of their changes so far. So the
  score is always the mean of the changes listed under it, and a lift that joins never moves it by itself.
"""
from bisect import bisect_right
from collections import namedtuple
from datetime import timedelta

from .muscle_balance_service import strength_rows
from .records_service import logged_sets

LEVEL_DAYS = 28
MIN_WORKOUTS = 3
OLD_DAYS = 56
MAX_REPS = 30

# A lift after one of its workouts: its level, the set behind it, how many workouts since its last long break and the
# row that set was logged in
Step = namedtuple('Step', 'day level best_set workouts row')


def group_rows(user, group, today):
    """All the user's strength rows whose main muscle is `group`, up to `today`: one query."""
    return strength_rows(user, today).filter(exercise__muscle_group=group).select_related('exercise', 'workout').defer(
        'exercise__instructions', 'exercise__images', 'exercise__primaryMuscles', 'exercise__secondaryMuscles')


def comparable_sets(rows):
    """
    [(row, reps, logged weight, load in lb)] of the sets of one lift that can be compared with each other. A lift
    without any load counts by reps alone (load 1). A Bodyweight Exercise counts only rows with a Body Weight Used;
    when it has none, only its sets without added weight.
    """
    sets = [(row, reps, weight, load) for row in rows for reps, weight, load in logged_sets(row) if reps >= 1]
    if rows and rows[0].exercise.body_weight_share is not None:
        weighed = [entry for entry in sets if entry[0].body_weight_used is not None]
        sets = weighed or [entry for entry in sets if not entry[2]]
    loaded = [entry for entry in sets if entry[3] > 0]
    return loaded or [(row, reps, weight, 1) for row, reps, weight, _ in sets]


class Lift:
    """One user's rows of one exercise as steps, one per workout, oldest first. `max_reps` ignores longer sets."""

    def __init__(self, rows, max_reps=None):
        rows = list(rows)
        self.exercise = rows[0].exercise
        self.logged_workouts = len({row.workout.id for row in rows})
        self.sets_on = [(row.workout.workout_day, row.sets) for row in rows]
        best = {}  # workout id -> (order, value, set, row) of its best set
        self.comparable = comparable_sets(rows)
        for row, reps, weight, load in self.comparable:
            if max_reps and reps > max_reps:
                continue
            workout = row.workout
            value = load * (1 + min(reps, MAX_REPS) / 30)
            if workout.id not in best or value > best[workout.id][1]:
                best_set = {'reps': reps, 'weight': weight, 'weight_unit': row.weight_unit}
                best[workout.id] = ((workout.workout_day, workout.date, workout.id), value, best_set, row)
        self.steps = self._steps(sorted(best.values(), key=lambda entry: entry[0]))
        self._days = [step.day for step in self.steps]

    @staticmethod
    def _steps(workouts):
        steps, first = [], 0  # `first`: oldest workout still in the 28 days
        for index, ((day, *_), *_) in enumerate(workouts):
            while workouts[first][0][0] <= day - timedelta(days=LEVEL_DAYS):
                first += 1
            _, level, best_set, row = max(reversed(workouts[first:index + 1]), key=lambda entry: entry[1])
            goes_on = steps and day - steps[-1].day < timedelta(days=OLD_DAYS)
            steps.append(Step(day, level, best_set, steps[-1].workouts + 1 if goes_on else 1, row))
        return steps

    def step_at(self, day):
        """The lift as of `day`: its last workout on or before it, or None."""
        index = bisect_right(self._days, day)
        return self.steps[index - 1] if index else None

    def is_old(self, day):
        step = self.step_at(day)
        return step is not None and step.day <= day - timedelta(days=OLD_DAYS)

    def counts(self, day):
        step = self.step_at(day)
        return step is not None and step.workouts >= MIN_WORKOUTS and not self.is_old(day)

    def sets_between(self, start, today):
        """Sets logged after `start`, up to `today`."""
        return sum(sets for day, sets in self.sets_on if start < day <= today)


def change_percent(level, baseline):
    return (level / baseline - 1) * 100


def strength_score(lifts, start, today, by_sets=False):
    """
    `score`: percent since `start`, None when no lift counts today. `counted`: the lifts that count today.
    `line`: [{day, score, mover}] from the first day one of them counts, one point per day they were trained; `mover` =
    the lift that moved the score most that day. `changes`: {exercise id: {start, now (Steps), change}} of the counted.
    `by_sets` weighs each lift by its sets in the period instead of equally.
    """
    counted = [lift for lift in lifts if lift.counts(today)]
    if not counted:
        return {'score': None, 'counted': [], 'line': [], 'changes': {}}
    days = sorted({start} | {step.day for lift in counted for step in lift.steps if start < step.day <= today})
    weights = {lift: lift.sets_between(start, today) if by_sets else 1 for lift in counted}
    total_weight = sum(weights.values()) or 1
    first_day = {lift: next(day for day in days if lift.counts(day)) for lift in counted}
    baseline = {lift: lift.step_at(first_day[lift]) for lift in counted}

    def change_on(lift, day):
        return change_percent(lift.step_at(day).level, baseline[lift].level) if day > first_day[lift] else 0

    line, before = [], dict.fromkeys(counted, 0)
    for day in days:
        if day < min(first_day.values()):
            continue
        now = {lift: change_on(lift, day) for lift in counted}
        moves = {lift: abs(weights[lift] * (now[lift] - before[lift])) for lift in counted}
        mover = max(moves, key=moves.get)
        score = sum(weights[lift] * now[lift] for lift in counted) / total_weight
        line.append({'day': day, 'score': score, 'mover': mover.exercise.name if moves[mover] else None})
        before = now
    changes = {lift.exercise.id: {'start': baseline[lift], 'now': lift.step_at(today), 'change': before[lift]}
               for lift in counted}
    return {'score': line[-1]['score'], 'counted': counted, 'line': line, 'changes': changes}

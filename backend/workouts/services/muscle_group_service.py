"""The facts behind one muscle group of the Muscle balance card, for its sheet on Progress. Computed on the fly."""
from collections import defaultdict
from datetime import timedelta

from django.db.models import Min

from ..models import PerformedExercise
from .best_lifts_service import _FIELDS as BEST_FIELDS, _bodyweight_best, heaviest_lift
from .muscle_balance_service import recent_start_of, set_shares, shown_usual, strength_rows, weeks_of_history

# Exercises not done for longer are left out. Longer than the weeks shown, so every counted set has its exercise listed
LISTED_DAYS = 26 * 7


def _best_of(exercise, rows, today):
    """`{kind: heaviest|added|reps, set}` as on the Best lifts card, or None without a set to show."""
    if exercise.body_weight_share is None:
        kind, best = 'heaviest', heaviest_lift(rows, today)
    else:
        kind, best = _bodyweight_best(rows, today)
    return best and {'kind': kind, 'set': best['shown']}


def _bests(user, exercise_ids, today):
    """{exercise id: its best set ever}. One query."""
    history = defaultdict(list)
    rows = (PerformedExercise.objects.filter(workout__user=user, exercise_id__in=exercise_ids)
            .order_by('workout__date', 'workout_id', 'id').select_related('workout', 'exercise').only(*BEST_FIELDS))
    for pe in rows:
        history[pe.exercise].append(pe)
    return {exercise.id: _best_of(exercise, rows, today) for exercise, rows in history.items()}


def _latest_first(exercises):
    return sorted(exercises.values(), key=lambda row: (-row['last_day'].toordinal(), row['exercise_name'].lower()))


class MuscleGroupService:
    @staticmethod
    def detail(user, group, today):
        """
        Weekly Sets per week (oldest first, the last one is the last 7 days; the others average to the usual),
        the exercises that count for the group, and the last workout that mainly trained it.
        """
        recent_start = recent_start_of(today)
        strength = strength_rows(user, today)
        weeks = weeks_of_history(strength.aggregate(first=Min('workout__workout_day'))['first'], recent_start)

        sets_per_week = [0.0] * (weeks + 1)
        main, also = {}, {}  # exercise id -> row
        performed = strength.filter(workout__workout_day__gt=today - timedelta(days=LISTED_DAYS)).values_list(
            'exercise_id', 'exercise__name', 'exercise__muscle_group', 'exercise__secondaryMuscles',
            'workout__workout_day', 'sets')
        for exercise_id, name, muscle_group, secondary_muscles, day, sets in performed:
            share = set_shares(muscle_group, secondary_muscles).get(group)
            if share is None:
                continue
            weeks_back = max(0, (recent_start - day).days + 6) // 7
            if weeks_back <= weeks:
                sets_per_week[weeks - weeks_back] += share * sets
            row = (main if muscle_group == group else also).setdefault(
                exercise_id, {'exercise_id': exercise_id, 'exercise_name': name, 'last_day': day})
            row['last_day'] = max(row['last_day'], day)

        bests = _bests(user, list(main), today)
        last = (strength.filter(exercise__muscle_group=group).order_by('-workout__workout_day', '-workout__date', '-workout_id')
                .values('workout_id', 'workout__name', 'workout__workout_day').first())
        return {
            'muscle_group': group,
            'recent_sets': sets_per_week[-1],
            'usual_sets': shown_usual(sum(sets_per_week[:-1]) / weeks if weeks else None),
            'weeks': [{'start': recent_start - timedelta(weeks=weeks - i), 'sets': sets}
                      for i, sets in enumerate(sets_per_week)],
            'exercises': [{**row, 'best': bests.get(row['exercise_id'])} for row in _latest_first(main)],
            'also_worked_by': _latest_first(also),
            'last_trained': last and {
                'workout_id': last['workout_id'], 'workout_name': last['workout__name'],
                'workout_day': last['workout__workout_day']},
        }

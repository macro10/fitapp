"""The facts behind one muscle group of the Muscle balance card, for its Area page. Computed on the fly."""
from datetime import timedelta

from .muscle_balance_service import MuscleBalanceService, set_shares, strength_rows

AREA_WEEKS = 8  # windows of 7 days on the Area page, the last 7 days included


class MuscleGroupService:
    @staticmethod
    def area(user, group, today):
        """
        The Area page: the group as on the Muscle balance card (state, last 7 days against the usual) and its
        Weekly Sets in the same windows of 7 days, oldest first; the last one ends on `today` (= recent_sets).
        """
        card = next(row for row in MuscleBalanceService.overview(user, today) if row['muscle_group'] == group)
        first_day = today - timedelta(weeks=AREA_WEEKS) + timedelta(days=1)
        sets_per_week = [0.0] * AREA_WEEKS
        performed = strength_rows(user, today).filter(workout__workout_day__gte=first_day).values_list(
            'exercise__muscle_group', 'exercise__secondaryMuscles', 'workout__workout_day', 'sets')
        for muscle_group, secondary_muscles, day, sets in performed:
            share = set_shares(muscle_group, secondary_muscles).get(group)
            if share:
                sets_per_week[(day - first_day).days // 7] += share * sets
        return {
            'muscle_group': group,
            'state': card['state'],
            'recent_sets': card['recent_sets'],
            'usual_sets': card['usual_sets'],
            'weeks': [{'ends_on': today - timedelta(weeks=AREA_WEEKS - 1 - i), 'sets': sets}
                      for i, sets in enumerate(sets_per_week)],
        }

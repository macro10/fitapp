"""The facts behind one muscle group of the Muscle balance card, for its Area page. Computed on the fly."""
from datetime import timedelta

from .muscle_balance_service import MuscleBalanceService, set_shares, strength_rows

AREA_WEEKS = 8  # windows of 7 days on the Area page, the last 7 days included
AREA_SESSIONS = 20  # sessions listed on the Area page, newest first
SAME_WITHIN_PERCENT = 2  # the last session against the one before: this close reads "about the same"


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
        sessions, sessions_total = MuscleGroupService.sessions(user, group, today)
        return {
            'muscle_group': group,
            'state': card['state'],
            'recent_sets': card['recent_sets'],
            'usual_sets': card['usual_sets'],
            'weeks': [{'ends_on': today - timedelta(weeks=AREA_WEEKS - 1 - i), 'sets': sets}
                      for i, sets in enumerate(sets_per_week)],
            'sessions': sessions,
            'sessions_total': sessions_total,
            'last_vs_previous': MuscleGroupService.last_vs_previous(sessions),
        }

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

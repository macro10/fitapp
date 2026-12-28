"""Set Goals: how many Weekly Sets a user aims for per muscle group, and the Next Area. Private to the user."""
from statistics import median

from ..analytics import is_today_somewhere
from ..models import SetGoal
from .muscle_balance_service import MUSCLE_GROUPS, MuscleBalanceService, sets_per_window

GOAL_SETS = {
    SetGoal.Level.FOCUS: 14,
    SetGoal.Level.NORMAL: 10,
    SetGoal.Level.MAINTAIN: 6,
    SetGoal.Level.OFF: None,
}
SUGGESTION_WEEKS = 8
MIN_TRAINED_WEEKS = 4  # of those, before anything is suggested


# --- Pure functions ---

def enough_training(windows):
    """`windows`: {group: its sets in each window of 7 days}. A new user, or one back after a break, has too few."""
    return sum(any(week) for week in zip(*windows.values())) >= MIN_TRAINED_WEEKS


def suggested_level(windows):
    """
    The level nearest to the user's median week. `windows`: the group's sets in each window of 7 days; those without
    any don't count.
    """
    trained = [sets for sets in windows if sets]
    if not trained:
        return SetGoal.Level.OFF
    usual = median(trained)
    levels = [level for level, sets in GOAL_SETS.items() if sets]
    return min(levels, key=lambda level: (abs(GOAL_SETS[level] - usual), GOAL_SETS[level]))  # a tie: the lower


def sets_short(group):
    return max(0, group['goal'] - group['recent_sets']) if group['goal'] else 0


def just_trained(group):
    """Was it the main muscle today or yesterday?"""
    return group['days_since'] is not None and group['days_since'] <= 1


def training_order(groups):
    """
    What to train first: groups with a goal, then not just trained, then most sets short, then longest ago.
    `groups` come in the fixed order, which settles the rest.
    """
    def key(group):
        days_since = float('inf') if group['days_since'] is None else group['days_since']
        return group['goal'] is None, just_trained(group), -sets_short(group), -days_since
    return sorted(groups, key=key)


def next_area(ordered):
    """The first group of `training_order` that is short of its goal and not just trained, or None."""
    return next((group['muscle_group'] for group in ordered if sets_short(group) and not just_trained(group)), None)


# --- Data ---

class SetGoalService:
    @staticmethod
    def overview(user, today):
        """The Muscle balance groups with their Set Goals, the order to train them in and the Next Area."""
        goals = SetGoalService._goals(user, today)
        groups = [{
            **group,
            'level': goals[group['muscle_group']].level,
            'goal': GOAL_SETS[goals[group['muscle_group']].level],
            'suggested': goals[group['muscle_group']].suggested,
        } for group in MuscleBalanceService.overview(user, today)]
        ordered = training_order(groups)
        return {
            'groups': groups,
            'order': [group['muscle_group'] for group in ordered],
            'next_area': next_area(ordered),
        }

    @staticmethod
    def set_level(user, group, level):
        SetGoal.objects.update_or_create(
            user=user, muscle_group=group, defaults={'level': level, 'suggested': False})

    @staticmethod
    def _goals(user, today):
        """
        {group: SetGoal}. Missing ones are suggested and stored, so that they don't drift. Until there is enough
        training they read Normal and are not stored; nor for a `today` that can't be today: a wrong date must not
        decide a lasting goal.
        """
        goals = _stored(user)
        if len(goals) == len(MUSCLE_GROUPS):
            return goals
        windows = sets_per_window(user, today, SUGGESTION_WEEKS)
        enough = enough_training(windows)
        missing = [
            SetGoal(user=user, muscle_group=group, suggested=True,
                    level=suggested_level(windows[group]) if enough else SetGoal.Level.NORMAL)
            for group in MUSCLE_GROUPS if group not in goals]
        if not (enough and is_today_somewhere(today)):
            return {**goals, **{goal.muscle_group: goal for goal in missing}}
        SetGoal.objects.bulk_create(missing, ignore_conflicts=True)
        return _stored(user)  # another request may have stored some first: those count


def _stored(user):
    return {goal.muscle_group: goal for goal in SetGoal.objects.filter(user=user)}

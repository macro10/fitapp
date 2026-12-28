from collections import defaultdict
from datetime import timedelta

from django.db.models import Max, Min, Q, Sum

from ..models import Exercise, PerformedExercise

MUSCLE_GROUPS = [group for group, _ in Exercise.MUSCLE_GROUPS]
SECONDARY_SHARE = 0.5
RECENT_DAYS = 7
USUAL_WEEKS = 8
ABOVE_RATIO = 1.25  # recent sets at least this many times the usual
LESS_RATIO = 0.5    # recent sets under this part of the usual
NEGLECTED_DAYS = 10

# The catalog's detailed muscles as our six groups (as migration 0006 set `muscle_group`)
GROUP_OF_MUSCLE = {
    'chest': 'chest',
    'lats': 'back',
    'middle back': 'back',
    'lower back': 'back',
    'traps': 'back',
    'shoulders': 'shoulders',
    'neck': 'shoulders',
    'biceps': 'arms',
    'triceps': 'arms',
    'forearms': 'arms',
    'quadriceps': 'legs',
    'calves': 'legs',
    'glutes': 'legs',
    'hamstrings': 'legs',
    'abductors': 'legs',
    'adductors': 'legs',
    'abdominals': 'core',
}


# --- Pure functions ---

def set_shares(muscle_group, secondary_muscles):
    """{group: what one set counts for it}: 1 for the main muscle group, half for each other one, once."""
    muscles = secondary_muscles if isinstance(secondary_muscles, list) else []  # free JSON on custom exercises
    shares = {GROUP_OF_MUSCLE.get(m.lower()): SECONDARY_SHARE for m in muscles if isinstance(m, str)}
    shares.pop(None, None)  # a muscle we don't know
    shares[muscle_group] = 1
    return shares


def trained_groups(rows):
    """
    The muscle groups that performed exercises `rows` trained: {main: [group], secondary: [group]}, in the fixed
    order of MUSCLE_GROUPS. A group that is main for any of them is only main. Counts as `strength_rows` does:
    no cardio, nothing without sets. Reads each row's `exercise`.
    """
    most = {}
    for row in rows:
        if row.sets > 0 and row.exercise.category != 'cardio':
            for group, share in set_shares(row.exercise.muscle_group, row.exercise.secondaryMuscles).items():
                most[group] = max(share, most.get(group, 0))
    return {
        'main': [group for group in MUSCLE_GROUPS if most.get(group) == 1],
        'secondary': [group for group in MUSCLE_GROUPS if most.get(group) == SECONDARY_SHARE],
    }


def weeks_of_history(first_day, recent_start):
    """
    Whole weeks the usual is averaged over, 0 to 8. A part week is left out: it starts with a workout by
    definition, so counting it as less than a week would make the usual too high.
    """
    days = (recent_start - first_day).days if first_day else 0
    return max(0, min(days // 7, USUAL_WEEKS))  # negative when the first workout is in the last 7 days


def shown_usual(usual):
    return None if usual is None else round(usual, 1)


def group_state(recent, usual, days_since, resting):
    """
    'above' | 'usual' | 'less' (Neglected) | 'resting' (no strength training at all this week, so nothing
    to compare; not Neglected) | 'none' (never trained) | 'new' (too little history to compare).
    `usual`: None without enough history. `days_since`: since it was last the main muscle, or None.
    `resting`: no sets for any group in the last 7 days.
    """
    if days_since is None and not recent and not usual:
        return 'none'
    if usual is None or (recent and not usual):  # nothing to compare with
        return 'new'
    if not recent and days_since is not None and days_since >= NEGLECTED_DAYS:  # secondary sets are training too
        return 'less'
    if resting:
        return 'resting'
    if recent < LESS_RATIO * usual:
        return 'less'
    if recent and recent >= ABOVE_RATIO * usual:
        return 'above'
    return 'usual'


# --- Shared with the Area page (muscle_group_service) ---

def strength_rows(user, today):
    """The user's strength exercises with sets, up to `today`."""
    return PerformedExercise.objects.filter(
        workout__user=user, workout__workout_day__lte=today, sets__gt=0).exclude(exercise__category='cardio')


def recent_start_of(today):
    """First of the last 7 days."""
    return today - timedelta(days=RECENT_DAYS - 1)


def sets_per_window(user, today, weeks):
    """{group: its Weekly Sets in each of the last `weeks` windows of 7 days}, oldest first; the last ends on `today`."""
    first_day = today - timedelta(weeks=weeks) + timedelta(days=1)
    windows = {group: [0.0] * weeks for group in MUSCLE_GROUPS}
    performed = strength_rows(user, today).filter(workout__workout_day__gte=first_day).values_list(
        'exercise__muscle_group', 'exercise__secondaryMuscles', 'workout__workout_day', 'sets')
    for muscle_group, secondary_muscles, day, sets in performed:
        for group, share in set_shares(muscle_group, secondary_muscles).items():
            if group in windows:
                windows[group][(day - first_day).days // 7] += share * sets
    return windows


class MuscleBalanceService:
    @staticmethod
    def overview(user, today):
        """Per muscle group: Weekly Sets of the last 7 days against the user's average week of the 8 before."""
        recent_start = recent_start_of(today)
        strength = strength_rows(user, today)
        days_per_group = list(
            strength.order_by().values_list('exercise__muscle_group')
            .annotate(first=Min('workout__workout_day'), last=Max('workout__workout_day')))
        last_trained = {group: last for group, _, last in days_per_group}
        weeks = weeks_of_history(min((first for _, first, _ in days_per_group), default=None), recent_start)
        usual_start = recent_start - timedelta(weeks=weeks)

        is_recent = Q(workout__workout_day__gte=recent_start)
        per_exercise = (
            strength.filter(workout__workout_day__gte=usual_start).order_by()
            .values_list('exercise_id', 'exercise__muscle_group', 'exercise__secondaryMuscles')
            .annotate(recent=Sum('sets', filter=is_recent, default=0), before=Sum('sets', filter=~is_recent, default=0))
        )
        recent, before = defaultdict(float), defaultdict(float)
        for _, muscle_group, secondary_muscles, recent_sets, before_sets in per_exercise:
            for group, share in set_shares(muscle_group, secondary_muscles).items():
                recent[group] += share * recent_sets
                before[group] += share * before_sets

        resting = not any(recent.values())
        groups = []
        for group in MUSCLE_GROUPS:
            usual = before[group] / weeks if weeks else None
            last = last_trained.get(group)
            days_since = (today - last).days if last else None
            groups.append({
                'muscle_group': group,
                'recent_sets': recent[group],
                'usual_sets': shown_usual(usual),
                'last_trained': last,
                'days_since': days_since,
                'state': group_state(recent[group], usual, days_since, resting),
            })
        return groups

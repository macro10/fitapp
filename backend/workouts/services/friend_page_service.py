"""
A friend's page: their last weeks in trained days and the lifts you both do. Only for a current friend; their workouts
come from the Feed.
"""
from datetime import timedelta

from ..models import PerformedExercise, Workout, to_lb
from .friendship_service import FriendshipService
from .habit_goal_service import WEEK, days_by_week, monday_of
from .performed_exercise_service import logged_weight

PAGE_WEEKS = 4
MAX_LIFTS = 20


class _BestSets:
    """One person's best logged sets of one exercise, by logged (added) weight only: a load would tell their body weight."""

    def __init__(self):
        self.heaviest = None  # ((lb, reps), weight as entered, its unit)
        self.most_reps = 0

    def add(self, pe, is_viewer):
        bodyweight = pe.exercise.body_weight_share is not None
        # Without a Body Weight Used the weight may be the typed body weight: never added weight, and nothing of a friend's
        weight_unknown = bodyweight and pe.body_weight_used is None
        if weight_unknown and not is_viewer:
            return
        for i, reps in enumerate((pe.reps_per_set or [])[:pe.sets]):
            weight = 0 if weight_unknown else logged_weight(pe, i)
            if not reps or not (bodyweight or weight > 0):
                continue
            self.most_reps = max(self.most_reps, reps)
            rank = (round(to_lb(weight, pe.weight_unit), 2), reps)
            if self.heaviest is None or rank > self.heaviest[0]:
                self.heaviest = (rank, weight, pe.weight_unit)

    @property
    def has_added(self):
        return self.heaviest[1] > 0

    def as_heaviest(self, added):
        (_, reps), weight, unit = self.heaviest
        return {'weight': weight, 'reps': reps, 'weight_unit': unit, 'added': added}

    def as_most_reps(self):
        return {'weight': None, 'reps': self.most_reps, 'weight_unit': None, 'added': False}


class _SharedLift:
    def __init__(self, exercise):
        self.exercise = exercise
        self.yours, self.theirs = _BestSets(), _BestSets()
        self.last_day = None

    def add(self, pe, is_viewer):
        (self.yours if is_viewer else self.theirs).add(pe, is_viewer)
        day = pe.workout.workout_day
        self.last_day = day if self.last_day is None else max(self.last_day, day)

    @property
    def is_shared(self):
        return self.yours.heaviest is not None and self.theirs.heaviest is not None

    def as_dict(self):
        both = {'yours': self.yours, 'theirs': self.theirs}
        bodyweight = self.exercise.body_weight_share is not None
        if bodyweight and not any(best.has_added for best in both.values()):
            sets = {whose: best.as_most_reps() for whose, best in both.items()}
        else:
            sets = {whose: best.as_heaviest(added=bodyweight) for whose, best in both.items()}
        return {'exercise': self.exercise, **sets}


class FriendPageService:
    @staticmethod
    def page(viewer, user_id, today):
        """
        `{user, weeks: [{starts_on, trained_days}], lifts}`, weeks oldest first, up to the week of `today`;
        None unless a friend (404).
        """
        friend = FriendshipService.friend(viewer, user_id)
        if friend is None:
            return None
        this_monday = monday_of(today)
        mondays = [this_monday - ago * WEEK for ago in reversed(range(PAGE_WEEKS))]
        trained = days_by_week(
            Workout.objects.filter(user=friend, workout_day__range=(mondays[0], this_monday + timedelta(days=6)))
            .values_list('workout_day', flat=True).distinct())
        return {
            'user': friend,
            'weeks': [{'starts_on': monday, 'trained_days': sorted(trained[monday])} for monday in mondays],
            'lifts': FriendPageService.lifts(viewer, friend),
        }

    @staticmethod
    def lifts(viewer, friend):
        """
        `{items: [{exercise, yours, theirs}], more}`: the catalog's strength exercises both have logged, the one either
        trained last first, at most MAX_LIFTS. Each one's set: the heaviest (then most reps); a Bodyweight Exercise's
        most added weight if either ever added any, else most reps.
        """
        def logged_by(user):
            return PerformedExercise.objects.filter(workout__user=user).values('exercise')

        rows = (PerformedExercise.objects
                .filter(workout__user__in=(viewer, friend), exercise__is_custom=False)
                .filter(exercise__in=logged_by(viewer)).filter(exercise__in=logged_by(friend))
                .exclude(exercise__category='cardio')
                .select_related('exercise', 'workout')
                .only('sets', 'reps_per_set', 'weights_per_set', 'weight_unit', 'body_weight_used',
                      'exercise__name', 'exercise__body_weight_share', 'workout__user_id', 'workout__workout_day'))
        lifts = {}
        for pe in rows:
            if pe.exercise_id not in lifts:
                lifts[pe.exercise_id] = _SharedLift(pe.exercise)
            lifts[pe.exercise_id].add(pe, is_viewer=pe.workout.user_id == viewer.pk)
        shared = sorted((lift for lift in lifts.values() if lift.is_shared), key=lambda lift: lift.exercise.name)
        shared.sort(key=lambda lift: lift.last_day, reverse=True)
        return {'items': [lift.as_dict() for lift in shared[:MAX_LIFTS]], 'more': len(shared) > MAX_LIFTS}

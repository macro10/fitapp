from collections import defaultdict

from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, IntegerField, OuterRef, Q, Sum
from django.db.models.functions import Coalesce

from ..models import Friendship, Kudos, PerformedExercise, Workout
from .friendship_service import is_self_or_friend, visible_owner_ids
from .records_service import compute_records

FEED_PAGE_SIZE = 20
FEED_MAX_PAGE = 100_000  # keeps the offset in range of any DB integer


def visible_kudos():
    """
    Kudos that still count: the giver is currently a friend of the workout's owner. Rows stay after
    an unfriend (spec) but are only returned while the giver could see the workout (ADR 0004).
    Callers must also only ask about workouts the viewer may see.
    """
    giver_is_friend = Friendship.objects.filter(
        Q(user_low_id=OuterRef('user_id'), user_high_id=OuterRef('workout__user_id'))
        | Q(user_low_id=OuterRef('workout__user_id'), user_high_id=OuterRef('user_id'))
    )
    return Kudos.objects.filter(Exists(giver_is_friend))


class KudosError(Exception):
    """Kudos that can't be given; `status` is the HTTP status, `code` a stable key."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class FeedService:
    @staticmethod
    def page(viewer, page_number):
        """
        One Feed page (1-based): the viewer's and their friends' saved workouts, all history,
        newest first (date, then id). Returns (workouts, has_next).
        """
        start = (page_number - 1) * FEED_PAGE_SIZE
        qs = (
            Workout.objects.filter(user_id__in=visible_owner_ids(viewer))
            .select_related('user')
            .annotate(
                exercise_count=Count('performed_exercises'),
                total_sets=Coalesce(Sum('performed_exercises__sets'), 0, output_field=IntegerField()),
                cardio_total_sec=Coalesce(
                    Sum('performed_exercises__duration_sec'), 0, output_field=IntegerField(),
                ),
            )
            .order_by('-date', '-id')
        )
        rows = list(qs[start:start + FEED_PAGE_SIZE + 1])
        workouts = rows[:FEED_PAGE_SIZE]
        FeedService._attach_kudos(viewer, workouts)
        return workouts, len(rows) > FEED_PAGE_SIZE

    @staticmethod
    def _attach_kudos(viewer, workouts):
        """Sets `kudos_count` and `kudoed_by_me` on each (visible) workout, in one query."""
        counts, mine = {}, set()
        rows = visible_kudos().filter(workout_id__in=[w.id for w in workouts]).values_list('workout_id', 'user_id')
        for workout_id, user_id in rows:
            counts[workout_id] = counts.get(workout_id, 0) + 1
            if user_id == viewer.pk:
                mine.add(workout_id)
        for w in workouts:
            w.kudos_count = counts.get(w.id, 0)
            w.kudoed_by_me = w.id in mine

    @staticmethod
    def has_friends(viewer):
        return Friendship.objects.filter(Q(user_low=viewer) | Q(user_high=viewer)).exists()

    @staticmethod
    def workout(viewer, workout_id):
        """A whole workout the viewer may see (own or a friend's, ADR 0004), else None (callers answer 404)."""
        workout = (
            Workout.objects.select_related('user')
            .prefetch_related('performed_exercises__exercise')
            .filter(id=workout_id)
            .first()
        )
        if workout is None or not is_self_or_friend(viewer, workout.user):
            return None
        FeedService.attach_kudos_givers(viewer, workout)
        return workout

    @staticmethod
    def attach_kudos_givers(viewer, workout):
        """Sets `kudos_givers`, `kudos_count`, `kudoed_by_me` on a visible workout."""
        workout.kudos_givers = FeedService.kudos_givers(workout)
        workout.kudos_count = len(workout.kudos_givers)
        workout.kudoed_by_me = any(u.pk == viewer.pk for u in workout.kudos_givers)

    @staticmethod
    def kudos_givers(workout):
        """Users whose Kudos on this (visible) workout count, oldest Kudos first."""
        return [k.user for k in visible_kudos().filter(workout=workout).select_related('user')]

    @staticmethod
    def give_kudos(viewer, workout_id):
        """
        Idempotent. Returns the workout, or None when the viewer can't see it (404).
        Raises KudosError(400) on the viewer's own workout.
        """
        workout = Workout.objects.select_related('user').filter(id=workout_id).first()
        if workout is None or not is_self_or_friend(viewer, workout.user):
            return None
        if workout.user_id == viewer.pk:
            raise KudosError(400, 'own_workout', "You can't give Kudos to your own workout.")
        try:
            with transaction.atomic():
                Kudos.objects.get_or_create(user=viewer, workout=workout)
        except IntegrityError:
            pass  # a concurrent give won the race: already given
        return workout

    @staticmethod
    def take_back_kudos(viewer, workout_id):
        """Idempotent. Returns the workout, or None when the viewer can't see it (404). Own workout → 400."""
        workout = Workout.objects.select_related('user').filter(id=workout_id).first()
        if workout is None or not is_self_or_friend(viewer, workout.user):
            return None
        if workout.user_id == viewer.pk:
            raise KudosError(400, 'own_workout', "You can't give Kudos to your own workout.")
        Kudos.objects.filter(user=viewer, workout=workout).delete()
        return workout


# Badge order within one exercise (as on the finish summary)
PR_KIND_ORDER = ['reps', 'heaviest', 'added', 'e1rm', 'distance', 'pace']
_UNUSED_EXERCISE_FIELDS = ('instructions', 'images', 'primaryMuscles', 'secondaryMuscles')


def _kind_rank(pr):
    return PR_KIND_ORDER.index(pr['kind']) if pr['kind'] in PR_KIND_ORDER else len(PR_KIND_ORDER)


def workout_prs(viewer, workouts):
    """
    {workout_id: [{exercise_id, exercise_name, kind, value, unit}]} for `workouts` (any owners): the records
    endpoint's PRs (records_service.compute_records over each owner's whole history of each exercise) whose
    workout is that one, in workout order. Derived on read, never stored; batched (2 queries per call; only the page's (owner, exercise) pairs' history).
    A Bodyweight Exercise's `e1rm` PR has `value: None` unless the viewer owns it (its load reveals body weight).
    """
    ids = [w.id for w in workouts]
    if not ids:
        return {}
    owner_of = {w.id: w.user_id for w in workouts}
    page_rows = list(
        PerformedExercise.objects.filter(workout_id__in=ids).order_by('workout_id', 'id')
        .values_list('workout_id', 'exercise_id')
    )
    pairs = {(owner_of[wid], ex_id) for wid, ex_id in page_rows}
    exercises_of = defaultdict(set)
    for owner_id, ex_id in pairs:
        exercises_of[owner_id].add(ex_id)
    only_pairs = Q()
    for owner_id, ex_ids in exercises_of.items():
        only_pairs |= Q(workout__user_id=owner_id, exercise_id__in=ex_ids)
    history = defaultdict(list)
    for pe in (PerformedExercise.objects.filter(only_pairs)
               .select_related('workout', 'exercise')
               .defer(*(f'exercise__{f}' for f in _UNUSED_EXERCISE_FIELDS))):
        key = (pe.workout.user_id, pe.exercise_id)
        if key in pairs:
            history[key].append(pe)

    found = defaultdict(lambda: defaultdict(list))  # workout_id -> exercise_id -> [pr]
    wanted = set(ids)
    for (owner_id, _), rows in history.items():
        exercise = rows[0].exercise
        is_cardio = exercise.category == 'cardio'
        is_bodyweight = not is_cardio and exercise.body_weight_share is not None
        for pr in compute_records(rows, is_cardio=is_cardio, is_bodyweight=is_bodyweight)['prs']:
            if pr['workout_id'] not in wanted:
                continue
            hidden = is_bodyweight and pr['kind'] == 'e1rm' and owner_id != viewer.pk
            found[pr['workout_id']][exercise.id].append({
                'exercise_id': exercise.id,
                'exercise_name': exercise.name,
                'kind': pr['kind'],
                'value': None if hidden else pr['value'],
                'unit': pr['unit'],
            })

    result = {wid: [] for wid in ids}
    seen = set()
    for wid, ex_id in page_rows:
        if (wid, ex_id) in seen:
            continue
        seen.add((wid, ex_id))
        result[wid].extend(sorted(found[wid].get(ex_id, []), key=_kind_rank))
    return result

from collections import defaultdict
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, IntegerField, Prefetch, Q, Sum
from django.db.models.functions import Coalesce

from ..models import Exercise, Friendship, Kudos, PerformedExercise, Workout, fallback_workout_day
from .comment_service import attach_comments
from .friendship_service import is_self_or_friend, visible_owner_ids, writer_is_friend_of_owner
from .push_service import notify_reaction
from .records_service import best_set_of, compute_records

FEED_PAGE_SIZE = 20
FEED_MAX_PAGE = 100_000  # keeps the offset in range of any DB integer
FEED_REACTED_BY = 3  # people named on a Feed Item; the workout page lists everyone
FRESH_FOR = timedelta(hours=24)


def is_fresh(workout, now):
    """
    Saved less than 24 hours ago, and not logged late: its Workout Day is at most one day before the day it
    was saved (New York's, as in fallback_workout_day: the server doesn't know where the user was).
    """
    return now - workout.saved_at < FRESH_FOR and fallback_workout_day(workout.saved_at) - workout.workout_day <= timedelta(days=1)


def shown_saved_at(workout, now):
    """
    `saved_at` as a Feed Item may show it, to the owner too. When a workout was saved is private (it tells who logs
    late, and when); the Feed needs it only for "5 h ago". So: to the minute while the workout is fresh, else None.
    """
    return workout.saved_at.replace(second=0, microsecond=0) if is_fresh(workout, now) else None


def visible_kudos():
    """
    Kudos that still count: the giver is currently a friend of the workout's owner. Rows stay after
    an unfriend (spec) but are only returned while the giver could see the workout (ADR 0004).
    Callers must also only ask about workouts the viewer may see.
    """
    return Kudos.objects.filter(Exists(writer_is_friend_of_owner()))


class KudosError(Exception):
    """Kudos that can't be given; `status` is the HTTP status, `code` a stable key."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class FeedService:
    @staticmethod
    def page(viewer, page_number, friend_ids, friend=None):
        """
        One Feed page (1-based): the viewer's and their friends' saved workouts, all history,
        newest first (date, then id). Only `friend`'s when given (see FriendshipService.friend).
        `friend_ids`: the viewer's friends, who come first in `reacted_by`.
        Returns (workouts, has_next).
        """
        owner_ids = visible_owner_ids(viewer) if friend is None else [friend.pk]
        start = (page_number - 1) * FEED_PAGE_SIZE
        newest_first = Workout.objects.filter(user_id__in=owner_ids).order_by('-date', '-id')
        workouts = FeedService.items(viewer, newest_first[start:start + FEED_PAGE_SIZE + 1], friend_ids)
        return workouts[:FEED_PAGE_SIZE], len(workouts) > FEED_PAGE_SIZE

    @staticmethod
    def items(viewer, workouts, friend_ids):
        """The queryset's workouts, all visible to the viewer, as a list with everything FeedItemSerializer reads."""
        workouts = list(
            workouts.select_related('user')
            .prefetch_related('performed_exercises', Prefetch(
                'performed_exercises__exercise',  # for the muscle groups trained
                queryset=Exercise.objects.defer('instructions', 'images', 'primaryMuscles'),
            ))
            .annotate(
                exercise_count=Count('performed_exercises'),
                total_sets=Coalesce(Sum('performed_exercises__sets'), 0, output_field=IntegerField()),
                cardio_total_sec=Coalesce(
                    Sum('performed_exercises__duration_sec'), 0, output_field=IntegerField(),
                ),
            )
        )
        FeedService._attach_kudos(viewer, workouts, friend_ids)
        attach_comments(workouts)
        return workouts

    @staticmethod
    def _attach_kudos(viewer, workouts, friend_ids):
        """
        Sets the Reaction counts of each (visible) workout, in one query, and `reacted_by`: a few of the
        others who reacted, the viewer's friends first, then newest.
        """
        by_workout = defaultdict(list)
        for k in visible_kudos().filter(workout_id__in=[w.id for w in workouts]).select_related('user'):
            by_workout[k.workout_id].append(k)
        for w in workouts:
            kudos = by_workout[w.id]
            FeedService._set_reactions(viewer, w, kudos)
            others = [k for k in kudos if k.user_id != viewer.pk]
            others.sort(key=lambda k: (k.user_id in friend_ids, k.created_at, k.id), reverse=True)
            w.reacted_by = others[:FEED_REACTED_BY]

    @staticmethod
    def _set_reactions(viewer, workout, kudos):
        """
        From a workout's visible Kudos rows: `reactions` {kind: count} and `my_reaction` (kind | None).
        `kudos_count` and `kudoed_by_me` say the same over all kinds.
        """
        workout.reactions = {kind: sum(k.kind == kind for k in kudos) for kind in Kudos.Kind.values}
        workout.my_reaction = next((k.kind for k in kudos if k.user_id == viewer.pk), None)
        workout.kudos_count = len(kudos)
        workout.kudoed_by_me = workout.my_reaction is not None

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
        """Sets a visible workout's Reaction counts and who reacted, oldest first (`reacted_by`, `kudos_givers`)."""
        workout.reacted_by = list(visible_kudos().filter(workout=workout).select_related('user'))
        workout.kudos_givers = [k.user for k in workout.reacted_by]
        FeedService._set_reactions(viewer, workout, workout.reacted_by)

    @staticmethod
    def give_kudos(viewer, workout_id, kind=Kudos.Kind.KUDOS):
        """
        The viewer's Reaction to the workout becomes `kind`. Idempotent. Returns the workout, or None when the viewer can't see it (404).
        Raises KudosError(400) on the viewer's own workout.
        """
        workout = Workout.objects.select_related('user').filter(id=workout_id).first()
        if workout is None or not is_self_or_friend(viewer, workout.user):
            return None
        if workout.user_id == viewer.pk:
            raise KudosError(400, 'own_workout', "You can't react to your own workout.")
        try:
            with transaction.atomic():
                kudos, created = Kudos.objects.update_or_create(user=viewer, workout=workout, defaults={'kind': kind})
                if created:
                    notify_reaction(kudos)
        except IntegrityError:
            pass  # given and taken back by other requests meanwhile: the answer shows what is left
        return workout

    @staticmethod
    def take_back_kudos(viewer, workout_id):
        """Idempotent. Returns the workout, or None when the viewer can't see it (404). Own workout → 400."""
        workout = Workout.objects.select_related('user').filter(id=workout_id).first()
        if workout is None or not is_self_or_friend(viewer, workout.user):
            return None
        if workout.user_id == viewer.pk:
            raise KudosError(400, 'own_workout', "You can't react to your own workout.")
        Kudos.objects.filter(user=viewer, workout=workout).delete()
        return workout


# Badge order within one exercise (as on the finish summary)
PR_KIND_ORDER = ['reps', 'heaviest', 'added', 'e1rm', 'distance', 'pace']
_UNUSED_EXERCISE_FIELDS = ('instructions', 'images', 'primaryMuscles', 'secondaryMuscles')


def _kind_rank(pr):
    return PR_KIND_ORDER.index(pr['kind']) if pr['kind'] in PR_KIND_ORDER else len(PR_KIND_ORDER)


# Which record a workout leads with; an estimate only when nothing else is a record
HEADLINE_KIND_ORDER = ['heaviest', 'added', 'reps', 'distance', 'pace', 'e1rm']


def _relative_gain(pr):
    previous = pr['previous_best']
    return abs(pr['value'] - previous) / previous if previous else float('inf')


def _headline_rank(pr):
    """
    Lowest leads: HEADLINE_KIND_ORDER, then the biggest relative gain. A Bodyweight Exercise's estimate
    comes last whatever its gain, for every viewer: its place would tell about the owner's body weight.
    """
    if pr['kind'] == 'e1rm' and pr['is_bodyweight']:
        return len(HEADLINE_KIND_ORDER), 0
    return HEADLINE_KIND_ORDER.index(pr['kind']), -_relative_gain(pr)


def _headline_set(pr):
    """The real set of an estimated 1RM; Body Weight Used only as a flag."""
    if pr['kind'] != 'e1rm' or pr['hidden']:
        return None
    best = pr['set']
    return {'weight': best['weight'], 'reps': best['reps'], 'weight_unit': best['weight_unit'],
            'uses_body_weight': best['body_weight_used'] is not None}


def _without_repeats(prs):
    """An estimate next to a real best of the same exercise is the same news twice."""
    with_real_best = {pr['exercise_id'] for pr in prs if pr['kind'] != 'e1rm'}
    return [pr for pr in prs if pr['kind'] != 'e1rm' or pr['exercise_id'] not in with_real_best]


def own_records(user, workouts):
    """
    The records the user set in these workouts of theirs (prefetched `performed_exercises`), the headline first:
    [{exercise_id, exercise_name, kind, value, previous_best, unit, set, workout_id, workout_day}].
    Of one exercise beaten twice in the same way, only the last.
    """
    ordered = sorted(workouts, key=lambda w: (w.date, w.id))
    prs_of = _prs_by_workout(user, ordered)
    last = {(pr['exercise_id'], pr['kind']): pr for w in ordered for pr in prs_of[w.id]}
    return [
        {**_marked_pr(pr), 'previous_best': pr['previous_best'], 'set': _headline_set(pr),
         'workout_id': pr['workout_id'], 'workout_day': pr['workout_day']}
        for pr in sorted(_without_repeats(last.values()), key=_headline_rank)
    ]


def _headline(prs):
    """
    The one record a workout leads with, and how many more it has: `more_records` (records) and `more_lifts`
    (other exercises with a record: what a card that names one lift counts); None without a record.
    """
    records = _without_repeats(prs)
    if not records:
        return None
    lead = min(records, key=_headline_rank)  # equal ranks: the exercise done first in the workout
    return {
        **_public_pr(lead),
        'gain': None if lead['hidden'] else round(abs(lead['value'] - lead['previous_best']), 2),
        # 'heaviest' is never a Bodyweight Exercise's: nothing about body weight in its set
        'set': lead['set'] if lead['kind'] == 'heaviest' else _headline_set(lead),
        'more_records': len(records) - 1,
        'more_lifts': len({pr['exercise_id'] for pr in records} - {lead['exercise_id']}),
    }


def _public_pr(pr):
    return {
        'exercise_id': pr['exercise_id'],
        'exercise_name': pr['exercise_name'],
        'is_custom': pr['is_custom'],  # a custom name is shown as typed, never shortened
        'kind': pr['kind'],
        'value': None if pr['hidden'] else pr['value'],
        'unit': pr['unit'],
    }


def _marked_pr(pr):
    """A PR with its record set (PR Mark); a hidden estimate's set is withheld too: which set wins depends on body weight."""
    return {
        **_public_pr(pr),
        'performed_exercise_id': None if pr['hidden'] else pr['performed_exercise_id'],
        'set_index': None if pr['hidden'] else pr['set_index'],
    }


def workout_records(viewer, workouts):
    """
    {workout_id: {prs, headline}} for `workouts` (any owners), from one batched read.
    prs: [{exercise_id, exercise_name, is_custom, kind, value, unit, performed_exercise_id, set_index}];
    headline: one of them + {gain, set, more_records, more_lifts} | None.
    """
    return {
        workout_id: {'prs': [_marked_pr(pr) for pr in prs], 'headline': _headline(prs)}
        for workout_id, prs in _prs_by_workout(viewer, workouts).items()
    }


def _prs_by_workout(viewer, workouts):
    """
    {workout_id: [PR event + exercise_id, exercise_name, is_bodyweight, hidden]}: the records
    endpoint's PRs (records_service.compute_records over each owner's whole history of each exercise) whose
    workout is that one, in workout order. Derived on read, never stored; batched (1 query per call, given prefetched `performed_exercises`; only the page's (owner, exercise) pairs' history).
    `hidden`: a Bodyweight Exercise's `e1rm` the viewer doesn't own; its numbers reveal body weight and never leave here.
    """
    ids = [w.id for w in workouts]
    if not ids:
        return {}
    owner_of = {w.id: w.user_id for w in workouts}
    page_rows = [(w.id, pe.exercise_id) for w in workouts for pe in w.performed_exercises.all()]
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
            found[pr['workout_id']][exercise.id].append({
                **pr,
                'exercise_id': exercise.id,
                'exercise_name': exercise.name,
                'is_custom': exercise.is_custom,
                'is_bodyweight': is_bodyweight,
                **({'set': best_set_of([pe for pe in rows if pe.workout_id == pr['workout_id']])}
                   if pr['kind'] == 'heaviest' else {}),
                'hidden': is_bodyweight and pr['kind'] == 'e1rm' and owner_id != viewer.pk,
            })

    result = {wid: [] for wid in ids}
    seen = set()
    for wid, ex_id in page_rows:
        if (wid, ex_id) in seen:
            continue
        seen.add((wid, ex_id))
        result[wid].extend(sorted(found[wid].get(ex_id, []), key=_kind_rank))
    return result

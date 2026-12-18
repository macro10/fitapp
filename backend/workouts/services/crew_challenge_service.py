"""
Crew Challenge: what the members who join it set out to do in one week, one per Crew and week.

Progress is derived from workouts. Nobody is ever named: not who proposed it, who is in it or who hasn't done their
part. Who isn't in it sees no progress. Changes lock as in crew_service: the user first, then the Crew.
"""
from collections import Counter, defaultdict
from datetime import timedelta

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from ..models import ChallengeMember, CrewChallenge, CrewMember, PerformedExercise, Workout
from .crew_service import MAX_MOMENTS, CrewError, _lock_own_crew, _not_found
from .habit_goal_service import WEEK, monday_of

WEDNESDAY, THURSDAY = 2, 3
LAST_DAY_TO_PROPOSE = timedelta(days=WEDNESDAY)  # later in a week, a challenge is for the next one
LAST_DAY_TO_JOIN = timedelta(days=THURSDAY)


def _week_to_propose(today):
    monday = monday_of(today)
    return monday if today - monday <= LAST_DAY_TO_PROPOSE else monday + WEEK


def _can_join(challenge, today):
    return today <= challenge.starts_on + LAST_DAY_TO_JOIN


def _can_take_back(challenge, user, member_ids):
    return challenge.proposed_by_id == user.pk and member_ids == [user.pk]


def _member_ids(challenge):
    return list(challenge.members.values_list('user_id', flat=True))


def _week_of(challenge):
    return challenge.starts_on, challenge.starts_on + timedelta(days=6)


def _trained(user_ids, start, end):
    """(user id, Workout Day), each once."""
    return (Workout.objects.filter(user_id__in=user_ids, workout_day__range=(start, end))
            .values_list('user_id', 'workout_day').distinct())


def _main_sets(user_ids, start, end):
    """Sets as Muscle balance counts them (no cardio); a challenge takes those with its group as their main muscle."""
    return (PerformedExercise.objects
            .filter(workout__user_id__in=user_ids, workout__workout_day__range=(start, end))
            .exclude(exercise__category='cardio'))


def _days_progress(challenge, member_ids, user):
    """Who has reached the days, as a number; and the viewer's own trained days."""
    days = Counter(user_id for user_id, _ in _trained(member_ids, *_week_of(challenge)))
    done = sum(count >= challenge.amount for count in days.values())
    return {'progress': {'done': done, 'of': len(member_ids)}, 'your_days': days[user.pk]}


def _sets_progress(challenge, member_ids):
    done = (_main_sets(member_ids, *_week_of(challenge))
            .filter(exercise__muscle_group=challenge.muscle_group).aggregate(done=Sum('sets'))['done'])
    return {'progress': {'done': done or 0, 'of': challenge.amount}, 'your_days': None}


# --- The day a challenge was reached; None when it wasn't ---

def _days_reached_on(challenge, member_ids, days_of):
    """`days_of`: {user id: [Workout Day]}, in order. The day the last one in it had trained as many days as asked."""
    start, end = _week_of(challenge)
    reached = []
    for user_id in member_ids:
        days = [day for day in days_of[user_id] if start <= day <= end]
        if len(days) < challenge.amount:
            return None
        reached.append(days[challenge.amount - 1])
    return max(reached)


def _sets_reached_on(challenge, member_ids, sets_of):
    """`sets_of`: {muscle group: [(user id, Workout Day, sets)]}, by day. The day the sum reached the amount."""
    start, end = _week_of(challenge)
    done = 0
    for user_id, day, sets in sets_of[challenge.muscle_group]:
        if user_id in member_ids and start <= day <= end:
            done += sets
            if done >= challenge.amount:
                return day
    return None


def _reached_on(challenges):
    """{challenge id: day or None}, with one query for all of a kind. `challenges` with their members prefetched."""
    fixed = {challenge.pk: challenge.reached_on for challenge in challenges if challenge.reached_on}
    challenges = [challenge for challenge in challenges if challenge.pk not in fixed]
    in_it = {challenge.pk: {member.user_id for member in challenge.members.all()} for challenge in challenges}
    reached = fixed
    for kind, reached_on in ((CrewChallenge.DAYS, _days_reached_on), (CrewChallenge.SETS, _sets_reached_on)):
        of_kind = [challenge for challenge in challenges if challenge.kind == kind]
        if not of_kind:
            continue
        user_ids = set().union(*(in_it[challenge.pk] for challenge in of_kind))
        weeks = [_week_of(challenge) for challenge in of_kind]
        span = min(start for start, _ in weeks), max(end for _, end in weeks)
        counted = defaultdict(list)
        if kind == CrewChallenge.DAYS:
            for user_id, day in _trained(user_ids, *span).order_by('workout_day'):
                counted[user_id].append(day)
        else:
            rows = (_main_sets(user_ids, *span)
                    .filter(exercise__muscle_group__in={challenge.muscle_group for challenge in of_kind})
                    .values('exercise__muscle_group', 'workout__user_id', 'workout__workout_day')
                    .annotate(done=Sum('sets')).order_by('workout__workout_day')
                    .values_list('exercise__muscle_group', 'workout__user_id', 'workout__workout_day', 'done'))
            for group, *row in rows:
                counted[group].append(row)
        for challenge in of_kind:
            reached[challenge.pk] = reached_on(challenge, in_it[challenge.pk], counted)
    return reached


def _seen_by(member, challenge, today):
    """The challenge as this Crew member may see it."""
    user = member.user
    member_ids = _member_ids(challenge)
    is_in = user.pk in member_ids
    can_take_back = _can_take_back(challenge, user, member_ids)
    seen = {
        'id': challenge.pk,
        'kind': challenge.kind,
        'amount': challenge.amount,
        'muscle_group': challenge.muscle_group,
        'starts_on': challenge.starts_on,
        'members': len(member_ids),
        'is_in': is_in,
        'hidden': not is_in and member.challenge_hidden_for == challenge.starts_on,
        'can_join': not is_in and _can_join(challenge, today),
        'can_leave': is_in and not can_take_back,
        'can_take_back': can_take_back,
        'progress': None,
        'your_days': None,
    }
    if not is_in:
        return seen
    if challenge.kind == CrewChallenge.DAYS:
        return {**seen, **_days_progress(challenge, member_ids, user)}
    return {**seen, **_sets_progress(challenge, member_ids)}


def _lock_challenge(user, challenge_id, today):
    """
    A running or coming challenge of the user's own Crew, which is locked with it. Any other id is a 404, existing
    or not; also an ended one, which nobody is shown any more.
    """
    challenge = _lock_own_crew(user).challenges.filter(pk=challenge_id, starts_on__gte=monday_of(today)).first()
    if challenge is None:
        raise _not_found()
    return challenge


def _leave(user_id, challenges):
    """The last one out ends a challenge, so it doesn't keep the week from a new one. Needs the Crew's lock."""
    ids = list(challenges.values_list('pk', flat=True))
    ChallengeMember.objects.filter(challenge_id__in=ids, user_id=user_id).delete()
    CrewChallenge.objects.filter(pk__in=ids, members__isnull=True).delete()


def leave_challenges_of(member):
    """
    Before a Crew membership goes. `keep_days_of` has locked the Crew. An ended challenge that wasn't reached goes
    altogether: without the member it might count as reached, which would tell the others who fell short. A reached
    one keeps its day, which would else move and tell who had been the last.
    """
    ended = list(CrewChallenge.objects.filter(
        crew_id=member.crew_id, members__user_id=member.user_id, starts_on__lte=timezone.now().date() - WEEK,
    ).prefetch_related('members'))
    days = _reached_on(ended)
    CrewChallenge.objects.filter(pk__in=[challenge.pk for challenge in ended if not days[challenge.pk]]).delete()
    for challenge in ended:
        challenge.reached_on = days[challenge.pk]
    CrewChallenge.objects.bulk_update([challenge for challenge in ended if challenge.reached_on], ['reached_on'])
    _leave(member.user_id, CrewChallenge.objects.filter(crew_id=member.crew_id))


class CrewChallengeService:
    @staticmethod
    def overview(user, today):
        """
        `challenge`: this week's, else next week's, else None. `can_propose_for`: the Monday a new one would be for,
        None when that week has one.
        """
        member = CrewMember.objects.select_related('user').filter(user=user).first()
        if member is None:
            return {'challenge': None, 'can_propose_for': None}
        monday = monday_of(today)
        challenges = {
            challenge.starts_on: challenge
            for challenge in CrewChallenge.objects.filter(
                crew_id=member.crew_id, starts_on__in=(monday, monday + WEEK))
        }
        challenge = challenges.get(monday) or challenges.get(monday + WEEK)
        week = _week_to_propose(today)
        return {
            'challenge': challenge and _seen_by(member, challenge, today),
            'can_propose_for': None if week in challenges else week,
        }

    @staticmethod
    def moments(user):
        """
        The challenges the user is in that were reached, newest first. `day` is the Workout Day that did it. Never
        whose it was, nor anyone's part: who is in it may be no friend of the user (ADR 0007).
        """
        member = CrewMember.objects.filter(user=user).select_related('crew').first()
        if member is None:
            return []
        challenges = list(member.crew.challenges.filter(members__user=user)
                          .order_by('-starts_on').prefetch_related('members'))
        days = _reached_on(challenges)
        reached = [{
            'starts_on': challenge.starts_on,
            'day': days[challenge.pk],
            'crew_name': member.crew.name,
            'kind': challenge.kind,
            'amount': challenge.amount,
            'muscle_group': challenge.muscle_group,
        } for challenge in challenges if days[challenge.pk]]
        return reached[:MAX_MOMENTS]

    @staticmethod
    @transaction.atomic
    def propose(user, wanted, today):
        """`wanted`: {kind, amount, muscle_group}. Whoever proposes is in it."""
        crew = _lock_own_crew(user)
        starts_on = _week_to_propose(today)
        if crew.challenges.filter(starts_on=starts_on).exists():
            raise CrewError(400, 'already_one', 'Your crew already has a challenge for that week')
        challenge = CrewChallenge.objects.create(crew=crew, starts_on=starts_on, proposed_by=user, **wanted)
        ChallengeMember.objects.create(challenge=challenge, user=user)

    @staticmethod
    @transaction.atomic
    def join(user, challenge_id, today):
        """Idempotent, also after the last day to join."""
        challenge = _lock_challenge(user, challenge_id, today)
        if challenge.members.filter(user=user).exists():
            return
        if not _can_join(challenge, today):
            raise CrewError(400, 'too_late', 'Joining was open until Thursday')
        ChallengeMember.objects.create(challenge=challenge, user=user)

    @staticmethod
    @transaction.atomic
    def leave(user, challenge_id, today):
        challenge = _lock_challenge(user, challenge_id, today)
        _leave(user.pk, CrewChallenge.objects.filter(pk=challenge.pk))

    @staticmethod
    @transaction.atomic
    def take_back(user, challenge_id, today):
        """One answer for "not yours" and "others are in", so it tells nobody anything about the others."""
        challenge = _lock_challenge(user, challenge_id, today)
        if not _can_take_back(challenge, user, _member_ids(challenge)):
            raise CrewError(400, 'cannot_take_back', "This challenge can't be taken back")
        challenge.delete()

    @staticmethod
    @transaction.atomic
    def hide(user, challenge_id, today):
        """"Not now": the user's card stays without a challenge for that week."""
        challenge = _lock_challenge(user, challenge_id, today)
        CrewMember.objects.filter(user=user).update(challenge_hidden_for=challenge.starts_on)

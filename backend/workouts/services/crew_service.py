"""Crew: a named group of up to 8 users who see each other's trained days of the current week (ADR 0007).

Every change locks the user first, then the Crew, so places and memberships are counted one at a time.
"""
from collections import defaultdict, namedtuple
from datetime import timedelta
from math import ceil

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Min
from django.db.models.functions import Lower
from django.utils import timezone

from ..models import Crew, CrewInvitation, CrewMember, CrewWeek, UserProfile, Workout
from .friendship_service import FriendshipService, crew_members, lock_friendship
from .habit_goal_service import WEEK, days_by_week, monday_of, streak_over
from .push_service import notify_crew_invitation

MAX_MEMBERS = 8
TARGET_WEEKS = 4  # a target is the average of this many weeks before
MAX_MOMENTS = 12


class CrewError(Exception):
    """A change that can't be made; `status` is the HTTP status, `code` a stable key."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def _not_found():
    return CrewError(404, 'not_found', 'Not found.')


def _lock_user(user):
    # no_key: others may still point a new row (an invitation) at this user meanwhile
    User.objects.select_for_update(no_key=True).get(pk=user.pk)


def _crew_of(user):
    return Crew.objects.filter(members__user=user).first()


def _lock_crew(crew_id):
    """The Crew, or None if it ended before the lock was ours."""
    return Crew.objects.select_for_update().filter(pk=crew_id).first()


def _lock_own_crew(user):
    _lock_user(user)  # only the user changes their own membership, so it holds from here on
    crew = _crew_of(user)
    if crew is None:
        raise _not_found()
    return _lock_crew(crew.pk)


def _trained_days(members, start, end):
    """{user id: {monday: {distinct Workout Days}}} from `start` to `end`"""
    days = defaultdict(list)
    rows = (Workout.objects
            .filter(user_id__in=[member.user_id for member in members], workout_day__range=(start, end))
            .values_list('user_id', 'workout_day').distinct())
    for user_id, day in rows:
        days[user_id].append(day)
    return {member.user_id: days_by_week(days[member.user_id]) for member in members}


# --- Crew Week: a target fixed per week, and one count for everybody ---

def _counting(members, monday):
    """Members who were in before that Monday; whoever joins during a week counts from the next one."""
    return [member for member in members if member.joined_on < monday]


def _count(members, trained, monday):
    return sum(len(trained[member.user_id][monday]) for member in members)


# A member's trained day, and the workout that made it one: their first of that day
CrewDay = namedtuple('CrewDay', 'user_id day workout_id')


def _days_in_order(members, weeks):
    """
    {monday: [CrewDay]} of `weeks`, in the order the days were saved. The n-th is the Crew's day n, after the days
    kept from members who have left (`departed_days`).
    """
    in_order = defaultdict(list)
    if not weeks:
        return in_order
    rows = (Workout.objects
            .filter(user_id__in=[member.user_id for member in members],
                    workout_day__range=(weeks[0].starts_on, weeks[-1].starts_on + timedelta(days=6)))
            .values('user_id', 'workout_day').annotate(first_id=Min('id')).order_by('first_id')
            .values_list('user_id', 'workout_day', 'first_id'))
    counting = {week.starts_on: {m.user_id for m in _counting(members, week.starts_on)} for week in weeks}
    for crew_day in map(CrewDay._make, rows):
        monday = monday_of(crew_day.day)
        if crew_day.user_id in counting.get(monday, ()):
            in_order[monday].append(crew_day)
    return in_order


def _reached_on(week, days):
    """
    The Workout Day that reached the target; None when short of it. When the days kept from members who have left
    reach it alone, theirs is unknown: the earliest day of the others then.
    """
    if not week.target or not days:
        return None
    place = week.target - week.departed_days
    if place <= 0:
        return min(crew_day.day for crew_day in days)
    return days[place - 1].day if place <= len(days) else None


@transaction.atomic
def _begin_weeks(crew_id, monday):
    """Fix the targets of all weeks up to `monday` that have none yet, also ones in which nobody looked."""
    crew = _lock_crew(crew_id)
    if crew is None:
        return
    latest = crew.weeks.last()
    first = (latest.starts_on if latest else monday_of(crew.started_on)) + WEEK
    mondays = [first + i * WEEK for i in range((monday - first) // WEEK + 1)]
    if not mondays:
        return
    members = list(crew.members.all())
    trained = _trained_days(members, first - TARGET_WEEKS * WEEK, monday - timedelta(days=1))
    weeks = []
    for starts_on in mondays:
        counting = _counting(members, starts_on)
        days = sum(_count(counting, trained, starts_on - i * WEEK) for i in range(1, TARGET_WEEKS + 1))
        weeks.append(CrewWeek(crew=crew, starts_on=starts_on, target=max(len(counting), ceil(days / TARGET_WEEKS))))
    CrewWeek.objects.bulk_create(weeks)


def _weeks_until(crew, monday):
    """The Crew's counted weeks up to `monday`, oldest first; none during the week it was started."""
    def stored():
        return list(crew.weeks.filter(starts_on__lte=monday))

    weeks = stored()
    if monday > (weeks[-1].starts_on if weeks else monday_of(crew.started_on)):
        _begin_weeks(crew.pk, monday)
        weeks = stored()
    return weeks


def _shared_week(weeks, members, trained, monday, user):
    """The numbers everyone in the Crew sees alike; `counts_you` is the viewer's own."""
    counts = {
        week.starts_on: _count(_counting(members, week.starts_on), trained, week.starts_on) + week.departed_days
        for week in weeks
    }
    target = weeks[-1].target if weeks else 0
    weeks_met = [
        counts[week.starts_on] >= week.target for week in weeks
        if week.target and (week.starts_on < monday or counts[monday] >= week.target)
    ]
    return {
        'trained_days': counts[monday] if target else _count(members, trained, monday),
        'target': target or None,
        'streak': streak_over(weeks_met)['current'],
        'counts_you': bool(target) and any(member.user_id == user.pk for member in _counting(members, monday)),
    }


@transaction.atomic
def keep_days_of(member):
    """Before a membership goes: keep the member's trained days, as a plain number, in the weeks they counted in."""
    _lock_user(member.user)
    # Only a week that has begun everywhere: on a Sunday evening in America the UTC date is Monday already,
    # and a target fixed now would still count this member. `leave` has begun the weeks by the member's own date.
    _begin_weeks(member.crew_id, monday_of(timezone.now().date() - timedelta(days=1)))
    weeks = list(CrewWeek.objects.filter(crew_id=member.crew_id, starts_on__gt=member.joined_on))
    if not weeks:
        return
    trained = _trained_days([member], weeks[0].starts_on, weeks[-1].starts_on + timedelta(days=6))
    for week in weeks:
        week.departed_days += _count([member], trained, week.starts_on)
    CrewWeek.objects.bulk_update(weeks, ['departed_days'])


def pending_invitations(user):
    """One per Crew, the newest first, also when several members invited the user."""
    by_crew = {}
    for invitation in CrewInvitation.objects.filter(to_user=user).select_related('crew', 'from_user'):
        by_crew.setdefault(invitation.crew_id, invitation)
    return list(by_crew.values())


class CrewService:
    @staticmethod
    def overview(user, today):
        """`{crew | None, invitations, suggest_start}`; the views turn the users in it into their public shape."""
        dismissed = UserProfile.objects.filter(user=user, crew_start_dismissed=True).exists()
        return {
            'crew': CrewService._crew_week(user, monday_of(today)),
            'invitations': pending_invitations(user),
            'suggest_start': not dismissed,
        }

    @staticmethod
    def _crew_week(user, monday):
        crew = _crew_of(user)
        if crew is None:
            return None
        weeks = _weeks_until(crew, monday)
        members = sorted(
            crew_members(user).select_related('user').order_by(Lower('user__username'), 'user_id'),
            key=lambda member: member.user_id != user.pk,  # the viewer first
        )
        trained = _trained_days(members, weeks[0].starts_on if weeks else monday, monday + timedelta(days=6))
        friend_ids = FriendshipService.friend_ids(user)
        return {
            'id': crew.pk,
            'name': crew.name,
            'max_members': MAX_MEMBERS,
            'week_starts_on': monday,
            'week': _shared_week(weeks, members, trained, monday, user),
            'members': [
                {
                    'user': member.user,
                    'trained_days': sorted(trained[member.user_id][monday]),
                    'is_friend': member.user_id in friend_ids,
                }
                for member in members
            ],
            # only the viewer's own: another member's friend is a stranger to them
            'invited': User.objects.filter(
                received_crew_invitations__crew=crew, received_crew_invitations__from_user=user,
            ).order_by(Lower('username'), 'id'),
        }

    @staticmethod
    def week_of(user, monday, today):
        """
        The Crew's week that starts on `monday`, as it was: {name, trained_days, target, streak, reached}. None without
        a Crew or a target, and in a week the user didn't count in yet. Nothing about who trained (ADR 0007).
        """
        member = CrewMember.objects.filter(user=user).select_related('crew').first()
        if member is None or not _counting([member], monday):
            return None
        weeks = _weeks_until(member.crew, monday)
        if not weeks or weeks[-1].starts_on != monday or not weeks[-1].target:
            return None
        members = list(member.crew.members.all())
        trained = _trained_days(members, weeks[0].starts_on, monday + timedelta(days=6))
        week = _shared_week(weeks, members, trained, monday, user)
        reached = week['trained_days'] >= week['target']
        missed = not reached and monday + WEEK <= today  # a running week can still go on with the streak
        return {
            'name': member.crew.name,
            'trained_days': week['trained_days'],
            'target': week['target'],
            'streak': 0 if missed else week['streak'],
            'reached': reached,
        }

    @staticmethod
    def day_of(workout, today):
        """
        Which day of the Crew's current week this workout was: {crew: {name}, number, target, reached (by this one)}.
        None when it wasn't one: no Crew or target, another week, or its day already counted.
        """
        monday = monday_of(today)
        crew = _crew_of(workout.user)
        if crew is None or monday_of(workout.workout_day) != monday:
            return None
        week = next((week for week in _weeks_until(crew, monday) if week.starts_on == monday), None)
        if week is None or not week.target:
            return None
        days = _days_in_order(list(crew.members.all()), [week])[monday]
        place = next((i for i, day in enumerate(days, start=1) if day.workout_id == workout.pk), None)
        if place is None:
            return None
        number = week.departed_days + place
        return {'crew': {'name': crew.name}, 'number': number, 'target': week.target, 'reached': number == week.target}

    @staticmethod
    def moments(user):
        """
        The weeks in which the user's Crew reached its target, newest first, from the first one the user counts in.
        `day` is the Workout Day that reached it. Never whose it was: a member may be no friend of the user (ADR 0007).
        """
        member = CrewMember.objects.filter(user=user).select_related('crew').first()
        if member is None:
            return []
        weeks = [week for week in member.crew.weeks.all() if _counting([member], week.starts_on)]
        in_order = _days_in_order(list(member.crew.members.all()), weeks)
        reached = []
        for week in reversed(weeks):
            days = in_order[week.starts_on]
            day = _reached_on(week, days)
            if day:
                reached.append({
                    'starts_on': week.starts_on,
                    'day': day,
                    'crew_name': member.crew.name,
                    'trained_days': week.departed_days + len(days),
                    'target': week.target,
                })
        return reached[:MAX_MOMENTS]

    @staticmethod
    @transaction.atomic
    def start(user, name, today):
        _lock_user(user)
        if _crew_of(user):
            raise CrewError(400, 'already_in_crew', "You're already in a crew")
        crew = Crew.objects.create(name=name, started_on=today)
        CrewMember.objects.create(crew=crew, user=user, joined_on=today)

    @staticmethod
    @transaction.atomic
    def rename(user, name):
        crew = _lock_own_crew(user)
        crew.name = name
        crew.save(update_fields=['name'])

    @staticmethod
    @transaction.atomic
    def leave(user, today):
        """Ends the membership and the invitations the user sent; nothing to do without a Crew."""
        try:
            crew = _lock_own_crew(user)
        except CrewError:
            return
        CrewInvitation.objects.filter(crew=crew, from_user=user).delete()
        _begin_weeks(crew.pk, monday_of(today))
        CrewMember.objects.get(user=user).delete()  # the last one out ends the Crew (see models)

    @staticmethod
    @transaction.atomic
    def invite(user, friend_id):
        """Invite a friend (idempotent). Anyone who isn't a friend is a 404, existing or not."""
        crew = _lock_own_crew(user)
        if not lock_friendship(user, friend_id):
            raise _not_found()
        if CrewMember.objects.filter(crew=crew, user_id=friend_id).exists():
            raise CrewError(400, 'already_member', 'Already in this crew')
        invitation, created = CrewInvitation.objects.get_or_create(crew=crew, from_user=user, to_user_id=friend_id)
        if created:
            notify_crew_invitation(invitation)

    @staticmethod
    def withdraw(user, friend_id):
        CrewInvitation.objects.filter(from_user=user, to_user_id=friend_id).delete()

    @staticmethod
    @transaction.atomic
    def accept(user, crew_id, today):
        """Join an inviting Crew (idempotent). Without an invitation a 404, whether the Crew exists or not."""
        _lock_user(user)
        crew = _lock_crew(crew_id)
        own_crew = _crew_of(user)
        if crew is None:
            raise _not_found()
        if own_crew == crew:
            return
        invitations = CrewInvitation.objects.filter(crew=crew, to_user=user)
        if not invitations.exists():
            raise _not_found()
        # before "leave yours first": nobody should leave a Crew for a place that isn't there
        if crew.members.count() >= MAX_MEMBERS:
            raise CrewError(400, 'crew_full', f'{crew.name} is full right now')
        if own_crew:
            raise CrewError(400, 'in_another_crew', f'Leave {own_crew.name} first to join {crew.name}')
        # a member whose Monday came earlier may have begun the next week: it stays as it is
        latest = crew.weeks.last()
        joined_on = max(today, latest.starts_on) if latest else today
        CrewMember.objects.create(crew=crew, user=user, joined_on=joined_on)
        invitations.delete()

    @staticmethod
    def decline(user, crew_id):
        """Silent: the invitation just disappears, and may be sent again."""
        CrewInvitation.objects.filter(crew_id=crew_id, to_user=user).delete()

    @staticmethod
    def dismiss_start(user):
        UserProfile.objects.update_or_create(user=user, defaults={'crew_start_dismissed': True})

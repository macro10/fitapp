"""Crew: a named group of up to 8 users who see each other's trained days of the current week (ADR 0007).

Every change locks the user first, then the Crew, so places and memberships are counted one at a time.
"""
from collections import defaultdict
from datetime import timedelta

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models.functions import Lower

from ..models import Crew, CrewInvitation, CrewMember, UserProfile, Workout
from .friendship_service import crew_member_ids, lock_friendship
from .habit_goal_service import monday_of

MAX_MEMBERS = 8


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


def _trained_days(user_ids, monday):
    """{user id: sorted Workout Days of that week}"""
    days = defaultdict(list)
    rows = (Workout.objects
            .filter(user_id__in=user_ids, workout_day__range=(monday, monday + timedelta(days=6)))
            .order_by('workout_day').values_list('user_id', 'workout_day').distinct())
    for user_id, day in rows:
        days[user_id].append(day)
    return days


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
        member_ids = crew_member_ids(user)
        trained = _trained_days(member_ids, monday)
        members = sorted(
            User.objects.filter(id__in=member_ids).order_by(Lower('username'), 'id'),
            key=lambda member: member.pk != user.pk,  # the viewer first
        )
        return {
            'id': crew.pk,
            'name': crew.name,
            'max_members': MAX_MEMBERS,
            'week_starts_on': monday,
            'members': [{'user': member, 'trained_days': trained[member.pk]} for member in members],
            # only the viewer's own: another member's friend is a stranger to them
            'invited': User.objects.filter(
                received_crew_invitations__crew=crew, received_crew_invitations__from_user=user,
            ).order_by(Lower('username'), 'id'),
        }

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
    def leave(user):
        """Ends the membership and the invitations the user sent; nothing to do without a Crew."""
        try:
            crew = _lock_own_crew(user)
        except CrewError:
            return
        CrewInvitation.objects.filter(crew=crew, from_user=user).delete()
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
        CrewInvitation.objects.get_or_create(crew=crew, from_user=user, to_user_id=friend_id)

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
        CrewMember.objects.create(crew=crew, user=user, joined_on=today)
        invitations.delete()

    @staticmethod
    def decline(user, crew_id):
        """Silent: the invitation just disappears, and may be sent again."""
        CrewInvitation.objects.filter(crew_id=crew_id, to_user=user).delete()

    @staticmethod
    def dismiss_start(user):
        UserProfile.objects.update_or_create(user=user, defaults={'crew_start_dismissed': True})

import secrets

from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import OuterRef, Q
from django.db.models.functions import Lower

from ..models import CrewInvitation, CrewMember, Friendship, FriendRequest, UserProfile
from .push_service import notify_friend_request


def _pair(a_id, b_id):
    """Friendship row key: lower user id first (one row per pair)."""
    return (a_id, b_id) if a_id < b_id else (b_id, a_id)


def are_friends(a, b):
    if a.pk == b.pk:
        return False
    low, high = _pair(a.pk, b.pk)
    return Friendship.objects.filter(user_low_id=low, user_high_id=high).exists()


def is_self_or_friend(viewer, owner):
    """
    The one cross-user read check (ADR 0004): may `viewer` see `owner`'s data?
    Every social endpoint that returns another user's data goes through this.
    """
    return viewer.pk == owner.pk or are_friends(viewer, owner)


def visible_owner_ids(viewer):
    """
    Bulk form of `is_self_or_friend`: ids of every user whose data `viewer` may see (self + friends).
    For list endpoints like the Feed; keep the two in step.
    """
    low = Friendship.objects.filter(user_low=viewer).values_list('user_high_id', flat=True)
    high = Friendship.objects.filter(user_high=viewer).values_list('user_low_id', flat=True)
    return {viewer.pk, *low, *high}


def writer_is_friend_of_owner(writer='user_id', owner='workout__user_id'):
    """
    Subquery for `Exists` on rows with a `user` and a `workout` (Kudos, comments): is that user currently a friend
    of the workout's owner? Other rows name the fields that hold the two ids.
    """
    return Friendship.objects.filter(
        Q(user_low_id=OuterRef(writer), user_high_id=OuterRef(owner))
        | Q(user_low_id=OuterRef(owner), user_high_id=OuterRef(writer))
    )


def crew_members(viewer):
    """
    The second cross-user read check (ADR 0007): the memberships of everyone in `viewer`'s Crew, themselves included; empty
    without one. It only ever guards usernames and trained days; anything else goes through `is_self_or_friend`.
    """
    return CrewMember.objects.filter(crew__members__user=viewer)


def lock_friendship(user, other_id):
    """Are the two friends? If so they stay it until the transaction ends (an unfriend waits)."""
    low, high = _pair(user.pk, other_id)
    return Friendship.objects.select_for_update().filter(user_low_id=low, user_high_id=high).first() is not None


class FriendRequestError(Exception):
    """A request that can't be sent; `status` is the HTTP status, `code` a stable key."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


class FriendshipService:
    @staticmethod
    def friends_of(user):
        """The user's friends, by username (case-insensitive)."""
        return User.objects.filter(
            Q(id__in=Friendship.objects.filter(user_low=user).values('user_high'))
            | Q(id__in=Friendship.objects.filter(user_high=user).values('user_low'))
        ).order_by(Lower('username'), 'id')

    @staticmethod
    def friend(user, friend_id):
        """The user's friend with this id, or None for anyone else: stranger, inactive, themselves, nobody."""
        return FriendshipService.friends_of(user).filter(is_active=True, id=friend_id).first()

    @staticmethod
    def friend_ids(user):
        """Ids of everyone `friend` finds, for `is_friend` on lists of people."""
        return set(FriendshipService.friends_of(user).filter(is_active=True).order_by().values_list('id', flat=True))

    @staticmethod
    def incoming(user):
        return FriendRequest.objects.filter(to_user=user).select_related('from_user')

    @staticmethod
    def outgoing(user):
        return FriendRequest.objects.filter(from_user=user).select_related('to_user')

    @staticmethod
    def make_friends(a, b):
        """Form the Friendship (idempotent) and drop any pending requests between the two."""
        low, high = _pair(a.pk, b.pk)
        with transaction.atomic():
            FriendRequest.objects.filter(
                Q(from_user=a, to_user=b) | Q(from_user=b, to_user=a)
            ).delete()
            try:
                with transaction.atomic():
                    Friendship.objects.get_or_create(user_low_id=low, user_high_id=high)
            except IntegrityError:
                pass  # a concurrent call formed it

    @staticmethod
    def send_request(sender, username):
        """
        Send a Friend Request to the user named `username` (case-insensitive exact match).
        Returns (outcome, target, request): outcome is 'requested' (new), 'pending' (already sent,
        idempotent) or 'friends' (they had requested you: Friendship formed at once).
        Raises FriendRequestError for blank / unknown / self / already friends.
        """
        username = (username or '').strip()
        if not username:
            raise FriendRequestError(400, 'username_required', 'Enter a username')
        # Registration allows names differing only in case: an exact match wins, else the oldest iexact one
        target = (User.objects.filter(username=username).first()
                  or User.objects.filter(username__iexact=username).order_by('id').first())
        if target is None:
            raise FriendRequestError(404, 'unknown_user', 'No user with that username')
        if target.pk == sender.pk:
            raise FriendRequestError(400, 'self', "That's you")
        if are_friends(sender, target):
            raise FriendRequestError(400, 'already_friends', f"You're already friends with {target.username}")

        if FriendRequest.objects.filter(from_user=target, to_user=sender).exists():
            FriendshipService.make_friends(sender, target)
            return 'friends', target, None
        try:
            with transaction.atomic():
                request, created = FriendRequest.objects.get_or_create(from_user=sender, to_user=target)
                if created:
                    notify_friend_request(request)
        except IntegrityError:  # concurrent duplicate send
            request, created = FriendRequest.objects.get(from_user=sender, to_user=target), False
        if FriendRequest.objects.filter(from_user=target, to_user=sender).exists():
            # they sent theirs at the same moment: neither saw the other's, so form it now
            FriendshipService.make_friends(sender, target)
            return 'friends', target, None
        return ('requested' if created else 'pending'), target, request

    @staticmethod
    def accept(user, request_id):
        """Recipient accepts; returns the new friend or None if no such request addressed to `user`."""
        request = FriendRequest.objects.filter(id=request_id, to_user=user).select_related('from_user').first()
        if request is None:
            return None
        with transaction.atomic():
            # only the delete that actually removes the row may form the Friendship (a cancel may have won)
            deleted, _ = FriendRequest.objects.filter(id=request.id).delete()
            if not deleted:
                return None
            FriendshipService.make_friends(user, request.from_user)
        return request.from_user

    @staticmethod
    def decline(user, request_id):
        """Recipient declines silently (the request just disappears; the sender may ask again)."""
        deleted, _ = FriendRequest.objects.filter(id=request_id, to_user=user).delete()
        return deleted > 0

    @staticmethod
    def cancel(user, request_id):
        """Sender takes back a pending request."""
        deleted, _ = FriendRequest.objects.filter(id=request_id, from_user=user).delete()
        return deleted > 0

    @staticmethod
    def unfriend(user, friend_id):
        """End the Friendship and any pending Crew invitation between the two; False if they weren't friends."""
        if friend_id == user.pk:
            return False
        low, high = _pair(user.pk, friend_id)
        with transaction.atomic():
            deleted, _ = Friendship.objects.filter(user_low_id=low, user_high_id=high).delete()
            CrewInvitation.objects.filter(
                Q(from_user=user, to_user_id=friend_id) | Q(from_user_id=friend_id, to_user=user)
            ).delete()
        return deleted > 0


def _new_invite_token():
    return secrets.token_urlsafe(24)


class InviteLinkService:
    """The user's personal Invite Link: opening it forms the Friendship directly (no approval)."""

    @staticmethod
    def get_token(user):
        """The current token, created on first call (a concurrent first call can't overwrite it)."""
        profile, _ = UserProfile.objects.get_or_create(user=user)
        if not profile.invite_token:
            UserProfile.objects.filter(pk=profile.pk, invite_token__isnull=True).update(
                invite_token=_new_invite_token(),
            )
            profile.refresh_from_db(fields=['invite_token'])
        return profile.invite_token

    @staticmethod
    def reset(user):
        """Issue a new token; the old one stops working at once."""
        profile, _ = UserProfile.objects.get_or_create(user=user)
        profile.invite_token = _new_invite_token()
        profile.save(update_fields=['invite_token'])
        return profile.invite_token

    @staticmethod
    def redeem(user, token):
        """
        Returns (outcome, owner): 'friends' (formed now) | 'already_friends' | 'own_link' | 'invalid' (owner None).
        """
        owner = None
        if isinstance(token, str) and token:
            profile = UserProfile.objects.filter(invite_token=token, user__is_active=True).select_related('user').first()
            owner = profile.user if profile else None
        if owner is None:
            return 'invalid', None
        if owner.pk == user.pk:
            return 'own_link', owner
        if are_friends(user, owner):
            return 'already_friends', owner
        FriendshipService.make_friends(user, owner)
        return 'friends', owner

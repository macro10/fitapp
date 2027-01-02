from django.db.models import Q
from django.utils import timezone

from ..models import CrewInvitation, FriendRequest, UserProfile
from .comment_service import comments_to
from .feed_service import visible_kudos


def social_seen_at(user):
    """When the user last looked at their news; None = never (all of it is new)."""
    return UserProfile.objects.filter(user=user).values_list('social_seen_at', flat=True).first()


def news_since(user, seen_at):
    """`{new_kudos, new_comments}` received after `seen_at`: the part of the badge that looking clears."""
    kudos = visible_kudos().filter(workout__user=user)
    comments = comments_to(user)
    if seen_at is not None:
        kudos = kudos.filter(created_at__gt=seen_at)
        comments = comments.filter(created_at__gt=seen_at)
    return {'new_kudos': kudos.count(), 'new_comments': comments.count()}


class SocialBadgeService:
    """The Friends tab badge: incoming Friend Requests and Crew invitations + Kudos and comments received since the Activity was last seen."""

    @staticmethod
    def badge(user):
        """
        `{incoming_requests, crew_invitations, new_kudos, new_comments}`. Pending ones count until handled; Kudos and
        others' comments on the user's own workouts or answering the user only after social_seen_at.
        """
        return {
            'incoming_requests': FriendRequest.objects.filter(to_user=user).count(),
            'crew_invitations': CrewInvitation.objects.filter(to_user=user).values('crew').distinct().count(),
            **news_since(user, social_seen_at(user)),
        }

    @staticmethod
    def mark_seen(user, up_to=None):
        """
        The Activity was on screen: clears the Kudos and comments part of the badge (requests and invitations keep
        counting). `up_to`: when the list shown was made; later news stays new. Never moves back or into the future.
        """
        now = timezone.now()
        seen_at = min(now, up_to) if up_to else now
        profile, _ = UserProfile.objects.get_or_create(user=user)
        UserProfile.objects.filter(
            Q(social_seen_at__isnull=True) | Q(social_seen_at__lt=seen_at), pk=profile.pk,
        ).update(social_seen_at=seen_at)

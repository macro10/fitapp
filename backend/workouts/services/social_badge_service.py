from django.utils import timezone

from ..models import CrewInvitation, FriendRequest, UserProfile
from .comment_service import visible_comments
from .feed_service import visible_kudos


class SocialBadgeService:
    """The Friends tab badge: incoming Friend Requests and Crew invitations + Kudos and comments received since the tab was last opened."""

    @staticmethod
    def badge(user):
        """
        `{incoming_requests, crew_invitations, new_kudos, new_comments}`. Pending ones count until handled; Kudos and
        others' comments on the user's own workouts only after social_seen_at.
        """
        seen_at = UserProfile.objects.filter(user=user).values_list('social_seen_at', flat=True).first()
        kudos = visible_kudos().filter(workout__user=user)
        comments = visible_comments().filter(workout__user=user).exclude(user=user)
        if seen_at is not None:
            kudos = kudos.filter(created_at__gt=seen_at)
            comments = comments.filter(created_at__gt=seen_at)
        return {
            'incoming_requests': FriendRequest.objects.filter(to_user=user).count(),
            'crew_invitations': CrewInvitation.objects.filter(to_user=user).values('crew').distinct().count(),
            'new_kudos': kudos.count(),
            'new_comments': comments.count(),
        }

    @staticmethod
    def mark_seen(user):
        """Opening the Friends tab: clears the Kudos and comments part of the badge (requests keep counting)."""
        now = timezone.now()
        profile, _ = UserProfile.objects.get_or_create(user=user)
        UserProfile.objects.filter(pk=profile.pk).update(social_seen_at=now)
        return now

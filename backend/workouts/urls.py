from rest_framework.routers import DefaultRouter
from .views import (
    ExerciseViewSet, WorkoutViewSet, PerformedExerciseViewSet, WorkoutTemplateViewSet, UserRegistrationView, UserProfileView, BodyWeightEntryViewSet, StrengthGoalViewSet, weekly_frequency,
    friends_overview, unfriend, send_friend_request, accept_friend_request, decline_friend_request, cancel_friend_request,
    invite_link, reset_invite_link, redeem_invite_link,
    friend_page, feed, feed_stories, feed_workout, feed_workout_kudos, feed_workout_comments, feed_workout_comment, feed_workout_comment_like, social_badge, social_seen, social_activity, habit_goal, plan_break, change_break,
    next_step, dismiss_next_step, set_goal,
    crew, crew_workout, crew_invited, accept_crew_invitation, decline_crew_invitation, dismiss_crew_start,
    crew_challenge, crew_challenge_me, crew_challenges, hide_crew_challenge,
)
from django.urls import path, include
from django.utils.dateparse import parse_datetime
from .analytics import get_weekly_workout_frequency
from .views import push, push_settings, push_subscribe, push_unsubscribe
from .views import dismiss_week_recap, week_recap, week_recap_card, week_recaps

router = DefaultRouter()
router.register(r'exercises', ExerciseViewSet)
router.register(r'workouts', WorkoutViewSet)
router.register(r'performed-exercises', PerformedExerciseViewSet)
router.register(r'templates', WorkoutTemplateViewSet, basename='template')
router.register(r'body-weight', BodyWeightEntryViewSet, basename='body-weight')
router.register(r'strength-goals', StrengthGoalViewSet, basename='strength-goal')

urlpatterns = router.urls + [
    path('profile/', UserProfileView.as_view(), name='user-profile'),
    path('register/', UserRegistrationView.as_view(), name='user-register'),
    path('analytics/', include('workouts.api.analytics.urls')),
    path('analytics/weekly-frequency/', weekly_frequency, name='weekly-frequency'),
    path('habit-goal/', habit_goal, name='habit-goal'),
    path('habit-goal/breaks/', plan_break, name='breaks'),
    path('habit-goal/breaks/<int:break_id>/', change_break, name='break'),
    path('set-goals/<str:group>/', set_goal, name='set-goal'),
    path('next-step/', next_step, name='next-step'),
    path('next-step/dismiss/', dismiss_next_step, name='next-step-dismiss'),
    path('friends/', friends_overview, name='friends'),
    path('friends/<int:user_id>/', unfriend, name='unfriend'),
    path('friends/<int:user_id>/page/', friend_page, name='friend-page'),
    path('friend-requests/', send_friend_request, name='friend-requests'),
    path('friend-requests/<int:request_id>/', cancel_friend_request, name='friend-request-cancel'),
    path('friend-requests/<int:request_id>/accept/', accept_friend_request, name='friend-request-accept'),
    path('friend-requests/<int:request_id>/decline/', decline_friend_request, name='friend-request-decline'),
    path('invite-link/', invite_link, name='invite-link'),
    path('invite-link/reset/', reset_invite_link, name='invite-link-reset'),
    path('invite-link/<str:token>/redeem/', redeem_invite_link, name='invite-link-redeem'),
    path('feed/', feed, name='feed'),
    path('feed/stories/', feed_stories, name='feed-stories'),
    path('feed/workouts/<int:workout_id>/', feed_workout, name='feed-workout'),
    path('feed/workouts/<int:workout_id>/kudos/', feed_workout_kudos, name='feed-workout-kudos'),
    path('feed/workouts/<int:workout_id>/comments/', feed_workout_comments, name='feed-workout-comments'),
    path('feed/workouts/<int:workout_id>/comments/<int:comment_id>/', feed_workout_comment, name='feed-workout-comment'),
    path('feed/workouts/<int:workout_id>/comments/<int:comment_id>/like/', feed_workout_comment_like,
         name='feed-workout-comment-like'),
    path('crew/', crew, name='crew'),
    path('crew/workouts/<int:workout_id>/', crew_workout, name='crew-workout'),
    path('crew/invited/<int:user_id>/', crew_invited, name='crew-invited'),
    path('crew/invitations/<int:crew_id>/accept/', accept_crew_invitation, name='crew-invitation-accept'),
    path('crew/invitations/<int:crew_id>/decline/', decline_crew_invitation, name='crew-invitation-decline'),
    path('crew/challenges/', crew_challenges, name='crew-challenges'),
    path('crew/challenges/<int:challenge_id>/', crew_challenge, name='crew-challenge'),
    path('crew/challenges/<int:challenge_id>/me/', crew_challenge_me, name='crew-challenge-me'),
    path('crew/challenges/<int:challenge_id>/hide/', hide_crew_challenge, name='crew-challenge-hide'),
    path('crew/dismiss-start/', dismiss_crew_start, name='crew-dismiss-start'),
    path('social/badge/', social_badge, name='social-badge'),
    path('social/seen/', social_seen, name='social-seen'),
    path('social/activity/', social_activity, name='social-activity'),
    path('recaps/', week_recaps, name='week-recaps'),
    path('recaps/card/', week_recap_card, name='week-recap-card'),
    path('recaps/<str:monday>/', week_recap, name='week-recap'),
    path('recaps/<str:monday>/dismiss/', dismiss_week_recap, name='week-recap-dismiss'),
    path('push/', push, name='push'),
    path('push/settings/', push_settings, name='push-settings'),
    path('push/subscriptions/', push_subscribe, name='push-subscriptions'),
    path('push/subscriptions/remove/', push_unsubscribe, name='push-subscription-remove'),
]

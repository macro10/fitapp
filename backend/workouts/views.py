from datetime import date

from django.db import transaction
from django.db.models import Count, IntegerField, Prefetch, Sum
from django.db.models.functions import Coalesce
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, render
from rest_framework import viewsets, generics, mixins
from rest_framework.permissions import SAFE_METHODS, AllowAny, IsAuthenticated
from .models import Exercise, Workout, PerformedExercise, StrengthGoal, WorkoutTemplate, UserProfile
from .serializers import (
    SetGoalSerializer,
    ExerciseSerializer,
    ExerciseSummarySerializer,
    WorkoutSerializer, 
    WorkoutContentsSerializer,
    PerformedExerciseSerializer, 
    UserRegistrationSerializer,
    WorkoutSummarySerializer,
    WorkoutTemplateSerializer,
    ExerciseHistorySessionSerializer,
    UserProfileSerializer,
    BodyWeightEntrySerializer,
    ReachedGoalSerializer,
    StrengthGoalBestQuerySerializer,
    StrengthGoalSerializer,
    BreakLengthSerializer,
    BreakSerializer,
    HabitGoalSerializer,
    NextStepDismissSerializer,
    PublicUserSerializer,
    CrewNameSerializer,
    FriendPageSerializer,
    CrewSerializer,
    ProposeChallengeSerializer,
    CommentInputSerializer,
    CommentSerializer,
    ReactionSerializer,
    IncomingFriendRequestSerializer, SocialSeenSerializer,
    OutgoingFriendRequestSerializer,
    FeedItemSerializer,
    SocialWorkoutSerializer,
    NotificationSettingsSerializer,
    PushEndpointSerializer,
    PushSubscriptionSerializer,
)
from django.contrib.auth.models import User
from .services.workout_service import WorkoutChanged, WorkoutService
from .services.exercise_service import ExerciseService
from .services.performed_exercise_service import PerformedExerciseService, body_weight_snapshot, snapshot_fields
from .services.workout_template_service import WorkoutTemplateService
from .services.body_weight_service import BodyWeightService
from .services.habit_goal_service import BreakService, HabitGoalService
from .services.muscle_balance_service import MUSCLE_GROUPS
from .services.next_step_service import NextStepService
from .services.records_service import RecordsService, parse_today as parse_records_today
from .services.session_glance_service import SessionGlanceService, required_today
from .services.set_goal_service import SetGoalService
from .services.strength_goal_service import StrengthGoalError, StrengthGoalService
from .services.friendship_service import FriendshipService, FriendRequestError, InviteLinkService
from .services.friend_page_service import FriendPageService
from .services.stories_service import stories
from .services.feed_service import FeedService, FEED_MAX_PAGE, KudosError, workout_records
from .services.comment_service import CommentError, CommentService, lock_comments
from .services.crew_challenge_service import CrewChallengeService
from .services.crew_service import CrewError, CrewService, pending_invitations
from .services.activity_service import activity
from .services.social_badge_service import SocialBadgeService
from .services.week_recap_service import WeekRecapService
from .services.push_service import PushService
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from .permissions.permissions import IsOwnerOfWorkout
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .analytics import get_weekly_workout_frequency, parse_day_range, parse_today

# Create your views here.
class ExerciseViewSet(viewsets.ModelViewSet):
    """
    retrieve:
    Return the given exercise.

    list:
    Return a list of all exercises.

    create:
    Create a new exercise.

    update:
    Update an existing exercise.

    partial_update:
    Partially update an existing exercise.

    destroy:
    Delete an exercise.
    """
    serializer_class = ExerciseSerializer
    permission_classes = [IsAuthenticated]
    queryset = Exercise.objects.all()

    def get_queryset(self):
        qs = ExerciseService.get_user_exercises(self.request.user)
        if self.action in ('update', 'partial_update', 'destroy'):
            # Global exercises are shared: only your own custom ones are writable (others 404)
            qs = qs.filter(owner=self.request.user)
        return qs

    def get_serializer_class(self):
        return ExerciseSummarySerializer if self.action == 'list' else super().get_serializer_class()

    def perform_create(self, serializer):
        # Force custom, owned by creator
        serializer.save(owner=self.request.user, is_custom=True)

    @action(detail=True, methods=['get'], serializer_class=ExerciseHistorySessionSerializer)
    def history(self, request, pk=None):
        """
        The requesting user's past sessions of this exercise, newest first.
        `?limit=` caps the count (default 20, max 100).
        """
        exercise = self.get_object()
        limit = _parse_limit(request.query_params.get('limit'))
        sessions = PerformedExerciseService.get_exercise_history(request.user, exercise.id, limit)
        return Response(ExerciseHistorySessionSerializer(sessions, many=True).data)

    @extend_schema(responses=OpenApiTypes.OBJECT)
    @action(detail=True, methods=['get'])
    def records(self, request, pk=None):
        """
        The requesting user's Personal Records of this exercise, computed from their logged workouts:
        `best_e1rm` (lb, with its set as entered; null with no eligible set), chronological `prs`
        (`workout_id`, `date`, `kind` heaviest|e1rm|distance|pace, `value`, `previous_best`, `unit`:
        lb for weights, mi|km for distance, sec per mi|km for pace) and a per-workout chart `series`
        (one point per workout: best est. 1RM in lb, or longest distance in km for cardio, null when it has none;
        strength points also carry the best `set`; see `series_unit`).
        `current_e1rm`: the Current Est. 1RM, shaped like `best_e1rm` plus `basis`: `recent` (best of the
        90 days up to `?today=`, the user's local date) or `latest` (none in that time: the latest workout's);
        null when `best_e1rm` is. A missing or invalid `today` (also one outside 2000-2100) means New York's date.
        """
        today = parse_records_today(request.query_params.get('today'))
        return Response(RecordsService.get_exercise_records(request.user, self.get_object(), today=today))


HISTORY_DEFAULT_LIMIT = 20
HISTORY_MAX_LIMIT = 100


def _parse_limit(raw):
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return HISTORY_DEFAULT_LIMIT
    return max(1, min(value, HISTORY_MAX_LIMIT))


class WorkoutViewSet(viewsets.ModelViewSet):
    """
    retrieve:
    Return the given workout.

    list:
    Return a list of all workouts for the authenticated user.

    create:
    Create a new workout for the authenticated user.

    update:
    Update an existing workout.

    partial_update:
    Partially update an existing workout.

    destroy:
    Delete a workout.

    contents:
    Replace the workout's name and all its exercises in one step.
    """
    serializer_class = WorkoutSerializer
    permission_classes = [IsAuthenticated]
    queryset = Workout.objects.all()

    def _is_summary_list(self):
        return self.action == 'list' and self.request.query_params.get('summary') in ('1', 'true', 'True')

    def get_queryset(self):
        qs = WorkoutService.get_user_workouts(self.request.user)
        if self._is_summary_list():
            qs = qs.prefetch_related(None).prefetch_related('performed_exercises', Prefetch(
                'performed_exercises__exercise',  # muscle groups and PRs, as the feed reads them
                queryset=Exercise.objects.defer('instructions', 'images', 'primaryMuscles'),
            )).annotate(
                cardio_total_sec=Sum('performed_exercises__duration_sec'),
                exercise_count=Count('performed_exercises'),
                total_sets=Coalesce(Sum('performed_exercises__sets'), 0, output_field=IntegerField()),
            )
        if self.request.method not in SAFE_METHODS:
            qs = WorkoutService.locked(qs)  # so every change below is one transaction
        return qs

    def get_serializer_class(self):
        # Use summary serializer only for list when ?summary=1
        if self._is_summary_list():
            return WorkoutSummarySerializer
        return WorkoutSerializer

    def list(self, request, *args, **kwargs):
        if not self._is_summary_list():
            return super().list(request, *args, **kwargs)
        workouts = list(self.filter_queryset(self.get_queryset()))
        context = {**self.get_serializer_context(), 'records': workout_records(request.user, workouts)}
        return Response(WorkoutSummarySerializer(workouts, many=True, context=context).data)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        return super().destroy(request, *args, **kwargs)

    @extend_schema(
        parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date", required=True)],
        responses=OpenApiTypes.OBJECT,
    )
    @action(detail=True, methods=['get'])
    def glance(self, request, pk=None):
        """
        The Session Glance of the user's own workout (else 404), `?today=` (local date, required): `{areas:
        [{muscle_group, recent_sets, usual_sets | null, state, level: focus|normal|maintain|off, goal | null}]
        (its strength groups, numbers as `analytics/muscle-balance/` for the same `today`; goal null = off),
        volume: {total, previous_total | null, change_pct | null, series: [{workout_id, workout_day, total_volume}]}
        (lb; against the workouts before it that trained exactly the same groups, up to 6, oldest first),
        lifts: [{performed_exercise_id, exercise_id, change: {kind: up|same|lower|new|best, by: weight|reps|pct | null,
        amount | null, unit: lb|kg|reps | null}, series: [{workout_day, value}]}]}` (strength rows, workout order).
        """
        today = required_today(request.query_params.get('today'))
        return Response(SessionGlanceService.glance(request.user, self.get_object(), today))

    @action(detail=True, methods=['put'])
    @transaction.atomic
    def contents(self, request, pk=None):
        """{name, version, performed_exercises: [{id?, ...as when creating}]} -> the workout plus `reached_goals`;
        409 workout_changed with the newest `workout` when `version` isn't its version any more."""
        workout = self.get_object()
        context = self.get_serializer_context()
        serializer = WorkoutContentsSerializer(workout, data=request.data, context=context)
        try:
            serializer.is_valid(raise_exception=True)
        except WorkoutChanged:
            response = _error(409, 'workout_changed', 'This workout was changed somewhere else.')
            response.data['workout'] = WorkoutSerializer(workout, context=context).data
            return response
        return Response(WorkoutSerializer(serializer.save(), context=context).data)

    def perform_destroy(self, instance):
        exercise_ids = set(instance.performed_exercises.values_list('exercise_id', flat=True))
        StrengthGoalService.lock_goals(self.request.user, exercise_ids)
        lock_comments(workout=instance)
        instance.delete()
        StrengthGoalService.sync_reached(self.request.user, exercise_ids)

class PerformedExerciseViewSet(viewsets.ModelViewSet):
    """
    retrieve:
    Return the given performed exercise.

    list:
    Return a list of all performed exercises for the authenticated user.

    create:
    Add a performed exercise to a workout owned by the authenticated user.

    update:
    Update a performed exercise.

    partial_update:
    Partially update a performed exercise.

    destroy:
    Delete a performed exercise.
    """
    serializer_class = PerformedExerciseSerializer
    permission_classes = [IsAuthenticated, IsOwnerOfWorkout]
    queryset = PerformedExercise.objects.all()

    def get_queryset(self):
        return PerformedExerciseService.get_user_performed_exercises(self.request.user)

    def _lock_workouts(self, *ids):
        list(WorkoutService.locked(Workout.objects.filter(user=self.request.user, pk__in=ids).order_by('pk')))

    def get_object(self):
        performed = super().get_object()
        if self.request.method in SAFE_METHODS:
            return performed
        self._lock_workouts(performed.workout_id)
        return super().get_object()  # as it is now; 404 if the workout's contents were replaced meanwhile

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        return super().destroy(request, *args, **kwargs)

    # total_volume (lb) is stored on the workout, and reached Strength Goals on the goal: keep both in step
    @transaction.atomic
    def perform_create(self, serializer):
        self._lock_workouts(serializer.validated_data['workout'].pk)
        StrengthGoalService.lock_goals(self.request.user, {serializer.validated_data['exercise'].pk})
        serializer.instance = PerformedExerciseService.create_performed_exercise(serializer.validated_data)
        StrengthGoalService.sync_reached(self.request.user, {serializer.instance.exercise_id})

    def perform_update(self, serializer):
        previous_workout = serializer.instance.workout
        target = serializer.validated_data.get('workout', previous_workout)
        if target.pk != previous_workout.pk:
            self._lock_workouts(target.pk)
        previous_exercise_id = serializer.instance.exercise_id
        exercise = serializer.validated_data.get('exercise')
        StrengthGoalService.lock_goals(
            self.request.user, {previous_exercise_id, exercise.pk if exercise else previous_exercise_id})
        performed = serializer.save()
        # a row moved to another exercise/workout is a new row for Body Weight Used (ADR 0003)
        if performed.exercise_id != previous_exercise_id or performed.workout_id != previous_workout.pk:
            fields = snapshot_fields(
                performed.exercise, body_weight_snapshot(performed.workout.user, performed.workout.workout_day))
            for name, value in fields.items():
                setattr(performed, name, value)
            performed.save(update_fields=list(fields))
        PerformedExerciseService.refresh_total_volume(performed.workout)
        if previous_workout.pk != performed.workout_id:
            PerformedExerciseService.refresh_total_volume(previous_workout)
        StrengthGoalService.sync_reached(self.request.user, {previous_exercise_id, performed.exercise_id})

    def perform_destroy(self, instance):
        workout = instance.workout
        StrengthGoalService.lock_goals(self.request.user, {instance.exercise_id})
        instance.delete()
        PerformedExerciseService.refresh_total_volume(workout)
        StrengthGoalService.sync_reached(self.request.user, {instance.exercise_id})

class WorkoutTemplateViewSet(mixins.CreateModelMixin,
                             mixins.ListModelMixin,
                             mixins.RetrieveModelMixin,
                             mixins.DestroyModelMixin,
                             viewsets.GenericViewSet):
    """
    list:
    Return the authenticated user's workout templates (newest first), with ordered exercises.

    create:
    Create a template from a name and an ordered list of {exercise_id, target_sets}.

    retrieve:
    Return one of the user's templates.

    destroy:
    Delete one of the user's templates.
    """
    serializer_class = WorkoutTemplateSerializer
    permission_classes = [IsAuthenticated]
    queryset = WorkoutTemplate.objects.all()

    def get_queryset(self):
        return WorkoutTemplateService.get_user_templates(self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

class UserProfileView(generics.RetrieveUpdateAPIView):
    """
    retrieve:
    The current user's preferences (`weight_unit`: lb | kg, default lb; `gender`: female | male,
    null until chosen).

    partial_update:
    Change the current user's preferences.
    """
    serializer_class = UserProfileSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_object(self):
        profile, _ = UserProfile.objects.get_or_create(user=self.request.user)  # retries get on a create race
        return profile


class BodyWeightEntryViewSet(mixins.ListModelMixin, mixins.CreateModelMixin,
                             mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """
    list:
    The current user's Body Weight Entries, newest first.

    create:
    Add an entry; one per day, so posting a date that already has one replaces its weight and unit (200).

    destroy:
    Delete an entry.
    """
    serializer_class = BodyWeightEntrySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return BodyWeightService.get_user_entries(self.request.user)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry, created = BodyWeightService.save_entry(request.user, **serializer.validated_data)
        return Response(self.get_serializer(entry).data, status=201 if created else 200)


class StrengthGoalViewSet(viewsets.GenericViewSet):
    """
    The current user's active Strength Goals (private), oldest first, at most three (more only when a reached
    one became active again); reached ones are at `reached/` and can only be deleted. Each comes with `best` (as the
    records endpoint's `best_e1rm`, null when there is none yet), `start_e1rm` and `target_e1rm` (lb) and
    `progress` (0-100, from start to target), and the Lift Trend as of `today`, the user's local date (query on
    reads, required in the body of every write): `trend` rising | stalled | falling | unknown, `projected_month`
    'YYYY-MM' | null, `deadline_outlook` ahead | behind | null, `points` [{workout_day, value (lb)}] of 12 weeks.
    400 `goal_limit` | `already_lifted` carry a message to show.
    """
    serializer_class = StrengthGoalSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        if self.action == 'destroy':  # a reached goal can be removed too
            return StrengthGoal.objects.filter(user=self.request.user)
        return StrengthGoalService.get_active_goals(self.request.user)

    def _payload(self, goals, today):
        progress = StrengthGoalService.progress(self.request.user, goals, today)
        return [{**self.get_serializer(goal).data, **progress[goal.id]} for goal in goals]

    def list(self, request):
        return Response(self._payload(list(self.get_queryset()), parse_today(request.query_params)))

    @action(detail=False, methods=['get'])
    def reached(self, request):
        """Reached goals, newest first: [{ id, exercise, weight, weight_unit, reps, reached_on, workout_id }]."""
        return Response(ReachedGoalSerializer(StrengthGoalService.get_reached_goals(request.user), many=True).data)

    @action(detail=False, methods=['get'])
    def best(self, request):
        """
        `?exercise_id=&today=`: { best, lifted }. `lifted`: the heaviest weight already lifted for those reps.
        `best`: what a goal set today on this exercise would start from. Can differ
        from the records endpoint for a Bodyweight Exercise (sets logged without a body weight).
        """
        query = StrengthGoalBestQuerySerializer(data=request.query_params, context=self.get_serializer_context())
        query.is_valid(raise_exception=True)
        return Response(StrengthGoalService.best_for_new_goal(request.user, **query.validated_data))

    def retrieve(self, request, pk=None):
        return Response(self._payload([self.get_object()], parse_today(request.query_params))[0])

    def create(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            goal = StrengthGoalService.create_goal(request.user, **serializer.validated_data)
        except StrengthGoalError as e:
            return _error(400, e.code, e.message)
        return Response(self._payload([goal], serializer.validated_data['today'])[0], status=201)

    def partial_update(self, request, pk=None):
        goal = self.get_object()
        serializer = self.get_serializer(goal, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        try:
            goal = StrengthGoalService.update_goal(goal, **serializer.validated_data)
        except StrengthGoal.DoesNotExist:
            raise Http404
        except StrengthGoalError as e:
            return _error(400, e.code, e.message)
        return Response(self._payload([goal], serializer.validated_data['today'])[0])

    def destroy(self, request, pk=None):
        self.get_object().delete()
        return Response(status=204)


class UserRegistrationView(generics.CreateAPIView):
    """
    create:
    Register a new user account.
    """
    queryset = User.objects.all()
    serializer_class = UserRegistrationSerializer
    permission_classes = [AllowAny]

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def weekly_frequency(request):
    data = get_weekly_workout_frequency(request.user, *parse_day_range(request.query_params))
    return Response({'weekly_frequency': data})

# --- Habit Goal, Streak and Breaks (private to the user) ---

@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    request=HabitGoalSerializer, responses=OpenApiTypes.OBJECT,
)
@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def habit_goal(request):
    """
    `?today=` (local date) on every method; all answer `{days_per_week | null, pending: {days_per_week | null, starts_on}
    | null, week: {starts_on, workout_days, done, status}, suggested_days_per_week | null, streak: {current, longest,
    forgiven, recent: {met, of}} | null, break: {id, starts_on, ends_on, weeks} | null}`. `break`: the running or next one.
    PUT `{days_per_week: 1-7}`: from this week if it has no goal, else next Monday. DELETE: no goal from next Monday.
    In the week the very first goal starts, both apply at once.
    """
    today = parse_today(request.query_params, changing=request.method != 'GET')
    if request.method == 'PUT':
        serializer = HabitGoalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        HabitGoalService.set_goal(request.user, serializer.validated_data['days_per_week'], today)
    elif request.method == 'DELETE':
        HabitGoalService.set_goal(request.user, None, today)
    return Response(HabitGoalService.overview(request.user, today))


@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    request=BreakSerializer, responses={201: OpenApiTypes.OBJECT},
)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def plan_break(request):
    """Plan a Break: `{starts_on: a Monday, this week's or later, weeks: 1-4}`. Answers like `habit-goal/`."""
    today = parse_today(request.query_params, changing=True)
    serializer = BreakSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    BreakService.plan(request.user, today=today, **serializer.validated_data)
    return Response(HabitGoalService.overview(request.user, today), status=201)


@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    request=BreakLengthSerializer, responses=OpenApiTypes.OBJECT,
)
@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def change_break(request, break_id):
    """
    PATCH `{weeks: 1-4}` changes the length; DELETE cancels a planned Break or ends a running one, keeping the weeks
    already passed. Both answer like `habit-goal/`.
    """
    today = parse_today(request.query_params, changing=True)
    if request.method == 'PATCH':
        serializer = BreakLengthSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        BreakService.change_length(request.user, break_id, serializer.validated_data['weeks'], today)
    else:
        BreakService.cancel(request.user, break_id, today)
    return Response(HabitGoalService.overview(request.user, today))


# --- Next Step (private to the user) ---

@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    responses=OpenApiTypes.OBJECT,
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def next_step(request):
    """
    `?today=` (local date): `{next_step: null | {kind, topic, ...facts}}`, at most one.
    habit: days_left (1-2). lift: reason untrained|stalled, exercise, best (as a goal's) | null, last_trained,
    days_since.
    """
    return Response({'next_step': NextStepService.get(request.user, parse_today(request.query_params))})


@extend_schema(request=NextStepDismissSerializer, responses={204: None})
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def dismiss_next_step(request):
    """"Not now": `{topic, today}`. Hides the topic for 14 days, the third time for good; nothing else that day. 204."""
    serializer = NextStepDismissSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    today = parse_today({'today': str(serializer.validated_data['today'])}, changing=True)
    NextStepService.dismiss(request.user, serializer.validated_data['topic'], today)
    return Response(status=204)


@extend_schema(request=SetGoalSerializer, responses=OpenApiTypes.OBJECT)
@api_view(['PUT'])
@permission_classes([IsAuthenticated])
def set_goal(request, group):
    """
    The Set Goal of one muscle group: `{level: focus|normal|maintain|off, today}`. Applies at once; answers like
    `analytics/muscle-balance/`. Unknown group: 404.
    """
    if group not in MUSCLE_GROUPS:
        raise Http404
    serializer = SetGoalSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    today = parse_today({'today': str(serializer.validated_data['today'])}, changing=True)
    SetGoalService.set_level(request.user, group, serializer.validated_data['level'])
    return Response(SetGoalService.overview(request.user, today))


# --- Social: Friendships and Friend Requests (ADR 0004: users appear only as PublicUserSerializer) ---

def _error(status, code, message):
    """Same `{error: {code, message, status}}` shape as the global exception handler."""
    return Response({'error': {'code': code, 'message': message, 'status': status}}, status=status)


def _not_found():
    return _error(404, 'not_found', 'Not found.')


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def friends_overview(request):
    """The current user's friends plus incoming and outgoing pending Friend Requests (newest first)."""
    user = request.user
    return Response({
        'friends': PublicUserSerializer(FriendshipService.friends_of(user), many=True).data,
        'incoming': IncomingFriendRequestSerializer(FriendshipService.incoming(user), many=True).data,
        'outgoing': OutgoingFriendRequestSerializer(FriendshipService.outgoing(user), many=True).data,
    })


@extend_schema(responses=None)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def unfriend(request, user_id):
    """End the Friendship with `user_id`, silently and for both sides."""
    if not FriendshipService.unfriend(request.user, user_id):
        return _not_found()
    return Response(status=204)


@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    responses=FriendPageSerializer)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def friend_page(request, user_id):
    """
    A friend's last four weeks, oldest first, the last being the week of `today`:
    `{user, weeks: [{starts_on, trained_days: [date]}], lifts: {items: [{exercise: {id, name}, yours, theirs}], more}}`,
    yours/theirs = best logged set `{weight, reps, weight_unit, added}`. Anyone but a current friend → 404, as for nobody.
    Their workouts: `/api/feed/?user=`.
    """
    page = FriendPageService.page(request.user, user_id, parse_today(request.query_params, changing=True))
    if page is None:
        return _not_found()
    return Response(FriendPageSerializer(page).data)


@extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def send_friend_request(request):
    """
    `{username}` (case-insensitive exact). 201 `{status: requested, request}` | 200 `{status: pending, request}`
    (already sent) | 201 `{status: friends, user}` (they had requested you). 404 unknown, 400 self / already friends.
    """
    username = request.data.get('username') if isinstance(request.data, dict) else None
    try:
        outcome, target, friend_request = FriendshipService.send_request(
            request.user, username if isinstance(username, str) else '',
        )
    except FriendRequestError as e:
        return _error(e.status, e.code, e.message)
    if outcome == 'friends':
        return Response({'status': 'friends', 'user': PublicUserSerializer(target).data}, status=201)
    return Response(
        {'status': outcome, 'request': OutgoingFriendRequestSerializer(friend_request).data},
        status=201 if outcome == 'requested' else 200,
    )


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def accept_friend_request(request, request_id):
    """Recipient only (anyone else 404): forms the Friendship. `{status: friends, user}`"""
    friend = FriendshipService.accept(request.user, request_id)
    if friend is None:
        return _not_found()
    return Response({'status': 'friends', 'user': PublicUserSerializer(friend).data})


@extend_schema(responses=None)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def decline_friend_request(request, request_id):
    """Recipient only (anyone else 404). Silent: the request just disappears and may be sent again."""
    if not FriendshipService.decline(request.user, request_id):
        return _not_found()
    return Response(status=204)


@extend_schema(responses=None)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def cancel_friend_request(request, request_id):
    """Sender only (anyone else 404): take back a pending request."""
    if not FriendshipService.cancel(request.user, request_id):
        return _not_found()
    return Response(status=204)


# --- Social: Feed ---

@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def feed(request):
    """
    `?page=N` (1-based, 20 per page): the viewer's and friends' workouts, newest first (date, then id).
    `{results: [Feed Item], next: N+1 | null, has_friends}`. Volume in lb; `prs` = PR badges (friend bodyweight e1rm value null);
    `headline` = the one record to lead with | null; `reacted_by` = up to 3 others who reacted, friends first, then newest.
    Page 1 also has `crew_moments`: the weeks in which the viewer's Crew reached its target (see CrewService.moments);
    and `challenge_moments`: the challenges the viewer is in that were reached (see CrewChallengeService.moments).
    `?user=` (id): only that friend's workouts, never these two; anyone but a current friend → 404, as for nobody.
    """
    friend = None
    if 'user' in request.query_params:
        user_id = request.query_params['user']
        if user_id.isdecimal() and len(user_id) < 20:
            friend = FriendshipService.friend(request.user, int(user_id))
        if friend is None:
            return _not_found()
    raw = request.query_params.get('page', '1')
    try:
        page = int(raw)
    except (TypeError, ValueError):
        page = 0
    if not 1 <= page <= FEED_MAX_PAGE:
        return _error(400, 'invalid_page', f'page must be an integer from 1 to {FEED_MAX_PAGE}')
    friend_ids = FriendshipService.friend_ids(request.user)
    workouts, has_next = FeedService.page(request.user, page, friend_ids, friend)
    data = {
        'results': _feed_items(request, workouts, friend_ids),
        'next': page + 1 if has_next else None,
        'has_friends': FeedService.has_friends(request.user),
    }
    if page == 1 and friend is None:
        data['crew_moments'] = CrewService.moments(request.user)
        data['challenge_moments'] = CrewChallengeService.moments(request.user)
    return Response(data)


def _feed_items(request, workouts, friend_ids):
    """Workouts from FeedService.items as Feed Items."""
    return FeedItemSerializer(workouts, many=True, context={
        'request': request,
        'records': workout_records(request.user, workouts),
        'friend_ids': friend_ids,
    }).data


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def feed_stories(request):
    """
    `{people: [{user, is_self, latest_id, latest_day, items: [Feed Item]}]}`: the viewer first, then friends with workouts
    saved in the last 24 hours (not logged late), newest first, then the others by latest Workout Day. At most 50 people.
    `items`: up to 5 of those workouts, oldest first; `latest_id` = the last one's | null; `latest_day` over all workouts | null.
    """
    friend_ids = FriendshipService.friend_ids(request.user)
    people = stories(request.user, friend_ids)
    items = iter(_feed_items(request, [w for p in people for w in p['items']], friend_ids))
    return Response({'people': [
        {
            'user': PublicUserSerializer(p['user']).data,
            'is_self': p['user'].pk == request.user.pk,
            'latest_id': p['items'][-1].id if p['items'] else None,
            'latest_day': p['latest_day'],
            'items': [next(items) for _ in p['items']],
        }
        for p in people
    ]})


# --- Invite Link ---

@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def invite_link(request):
    """`{token}`: the current user's Invite Link token (created on first call)."""
    return Response({'token': InviteLinkService.get_token(request.user)})


@extend_schema(request=None, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def reset_invite_link(request):
    """`{token}`: a new token; the old link stops working at once."""
    return Response({'token': InviteLinkService.reset(request.user)})


@extend_schema(request=None, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def redeem_invite_link(request, token):
    """
    Always 200 `{status, user}`: friends (formed now) | already_friends | own_link (user = the link's owner)
    | invalid (reset/unknown token, user null).
    """
    outcome, owner = InviteLinkService.redeem(request.user, token)
    return Response({'status': outcome, 'user': PublicUserSerializer(owner).data if owner else None})


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def feed_workout(request, workout_id):
    """
    A whole workout read-only, own or a friend's (anyone else 404, never 403, ADR 0004).
    Weights as entered + weight_unit, volume in lb; never Body Weight Used.
    """
    workout = FeedService.workout(request.user, workout_id)
    if workout is None:
        return _not_found()
    return Response(SocialWorkoutSerializer(
        workout, context={
            'request': request,
            'records': workout_records(request.user, [workout]),
            'friend_ids': FriendshipService.friend_ids(request.user),
        },
    ).data)


@extend_schema(request=None, responses=OpenApiTypes.OBJECT)
@api_view(['PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def feed_workout_kudos(request, workout_id):
    """
    PUT `{kind?}` sets the viewer's Reaction (Kudos without a kind; unknown → 400), DELETE takes it back; both
    idempotent. Friend's workout only: own → 400, anyone else's → 404 (ADR 0004).
    `{kudos_count, kudoed_by_me, kudos: [user], reactions: {kind: count}, my_reaction,
    reacted_by: [{user, kind, is_friend}]}`.
    """
    try:
        if request.method == 'PUT':
            reaction = ReactionSerializer(data=request.data)
            reaction.is_valid(raise_exception=True)
            workout = FeedService.give_kudos(request.user, workout_id, reaction.validated_data['kind'])
        else:
            workout = FeedService.take_back_kudos(request.user, workout_id)
    except KudosError as e:
        return _error(e.status, e.code, e.message)
    if workout is None:
        return _not_found()
    FeedService.attach_kudos_givers(request.user, workout)
    return Response({
        'kudos_count': workout.kudos_count,
        'kudoed_by_me': workout.kudoed_by_me,
        'kudos': PublicUserSerializer(workout.kudos_givers, many=True).data,
        'reactions': workout.reactions,
        'my_reaction': workout.my_reaction,
        'reacted_by': ReactionSerializer(
            workout.reacted_by, many=True, context={'friend_ids': FriendshipService.friend_ids(request.user)},
        ).data,
    })


@extend_schema(request=CommentInputSerializer, responses=OpenApiTypes.OBJECT)
@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def feed_workout_comments(request, workout_id):
    """
    Own or a friend's workout only, anyone else's → 404 (ADR 0004).
    GET `{comments: [{id, user, text, created_at, can_delete, is_friend, parent_id, reply_to, like_count, liked_by_me}]}`,
    oldest first; a reply has the `parent_id` of its top comment. POST `{text, client_id, reply_to?}` (a UUID per comment,
    the id of the comment it answers) answers the comment: 201, or 200 when this `client_id` was already sent; too many in
    a minute → 429; nothing to reply to → 404 `comment_gone`.
    """
    context = {'request': request, 'friend_ids': FriendshipService.friend_ids(request.user)}
    if request.method == 'GET':
        comments = CommentService.list(request.user, workout_id)
        if comments is None:
            return _not_found()
        return Response({'comments': CommentSerializer(comments, many=True, context=context).data})
    comment_input = CommentInputSerializer(data=request.data)
    comment_input.is_valid(raise_exception=True)
    try:
        posted = CommentService.post(request.user, workout_id, **comment_input.validated_data)
    except CommentError as e:
        return _error(e.status, e.code, e.message)
    if posted is None:
        return _not_found()
    comment, created = posted
    return Response(CommentSerializer(comment, context=context).data, status=201 if created else 200)


@extend_schema(request=None, responses=None)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def feed_workout_comment(request, workout_id, comment_id):
    """One's own comment, or any on one's own workout, with its replies: 204. Every other → 404."""
    if CommentService.delete(request.user, workout_id, comment_id) is None:
        return _not_found()
    return Response(status=204)


@extend_schema(request=None, responses=OpenApiTypes.OBJECT)
@api_view(['PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def feed_workout_comment_like(request, workout_id, comment_id):
    """Like a comment / take it back, idempotent: `{like_count, liked_by_me}`. One's own → 400, one that doesn't show → 404."""
    try:
        comment = CommentService.like(request.user, workout_id, comment_id, liked=request.method == 'PUT')
    except CommentError as e:
        return _error(e.status, e.code, e.message)
    if comment is None:
        return _not_found()
    return Response({'like_count': comment.like_count, 'liked_by_me': comment.liked_by_me})


# --- Friends tab badge ---

@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def social_badge(request):
    """`{incoming_requests, crew_invitations, new_kudos, new_comments}`: pending ones + what came in since last seen."""
    return Response(SocialBadgeService.badge(request.user))


@extend_schema(request=None, responses=None)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def social_seen(request):
    """
    The user saw the Activity: Kudos and comments received up to `up_to` (optional: its `as_of`), or else until now,
    stop counting. 204.
    """
    seen = SocialSeenSerializer(data=request.data)
    seen.is_valid(raise_exception=True)
    SocialBadgeService.mark_seen(request.user, seen.validated_data.get('up_to'))
    return Response(status=204)


def _activity_item(item):
    if item['kind'] == 'reaction':
        people = [{**person, 'user': PublicUserSerializer(person['user']).data} for person in item['people']]
        return {**item, 'people': people}
    return {**item, 'user': PublicUserSerializer(item['user']).data}


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def social_activity(request):
    """
    `{requests, invitations, items, unseen, as_of}`: everything unanswered, then what friends did (reactions per workout,
    comments, replies) in the last 30 days, newest first, at most 50. Reading it clears nothing: POST social/seen/.
    """
    user = request.user
    answer = activity(user)
    return Response({
        'requests': IncomingFriendRequestSerializer(FriendshipService.incoming(user), many=True).data,
        'invitations': _crew_invitations(pending_invitations(user)),
        'items': [_activity_item(item) for item in answer['items']],
        'unseen': answer['unseen'],
        'as_of': answer['as_of'],
    })


# --- Social: Crew (ADR 0007: members see each other's username and trained days, nothing else) ---

TODAY_PARAMETER = OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")


def _crew_today(request):
    """Always within a day of the server's date, so nobody can page through another member's history."""
    return parse_today(request.query_params, changing=True)


def _crew_invitations(invitations):
    return [
        {
            'crew': {'id': invitation.crew.id, 'name': invitation.crew.name},
            'from': PublicUserSerializer(invitation.from_user).data,
        }
        for invitation in invitations
    ]


def _crew_response(user, today, status=200):
    overview = CrewService.overview(user, today)
    crew = overview['crew'] and {**overview['crew'], **CrewChallengeService.overview(user, today)}
    return Response({
        'crew': crew and CrewSerializer(crew).data,
        'invitations': _crew_invitations(overview['invitations']),
        'suggest_start': overview['suggest_start'],
    }, status=status)


def _change_crew(request, change, *args, status=200):
    """Runs a CrewService change and answers with the new overview, or with its error."""
    today = _crew_today(request)
    try:
        change(request.user, *args)
    except CrewError as e:
        return _error(e.status, e.code, e.message)
    return _crew_response(request.user, today, status)


def _crew_name(request):
    serializer = CrewNameSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data['name']


@extend_schema(parameters=[TODAY_PARAMETER], request=CrewNameSerializer, responses=OpenApiTypes.OBJECT)
@api_view(['GET', 'POST', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def crew(request):
    """
    `?today=` (local date) here and on the invitation endpoints; all answer `{crew: {id, name, max_members,
    week_starts_on, week: {trained_days, target | null (the week it was started), streak, counts_you},
    members: [{user, trained_days: this week's, is_friend}] (viewer first), invited: [user] (by the viewer),
    challenge (see CrewChallengeSerializer) | null, can_propose_for: Monday | null} | null,
    invitations: [{crew: {id, name}, from: user}], suggest_start}`.
    POST `{name}`: start one (201). PATCH `{name}`: rename, any member. DELETE: leave; the last one out ends it.
    """
    if request.method == 'POST':
        return _change_crew(request, CrewService.start, _crew_name(request), _crew_today(request), status=201)
    if request.method == 'PATCH':
        return _change_crew(request, CrewService.rename, _crew_name(request))
    if request.method == 'DELETE':
        return _change_crew(request, CrewService.leave, _crew_today(request))
    return _crew_response(request.user, _crew_today(request))


@extend_schema(parameters=[TODAY_PARAMETER], responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def crew_workout(request, workout_id):
    """
    Which day of the Crew's current week the user's own workout was (else 404): `{crew: {name}, number, target,
    reached}`, `reached` only for the day that reached the target. `null` when it wasn't one (see CrewService.day_of).
    """
    workout = get_object_or_404(Workout.objects.select_related('user'), pk=workout_id, user=request.user)
    return JsonResponse(CrewService.day_of(workout, _crew_today(request)), safe=False)  # Response(None) has no body


@extend_schema(parameters=[TODAY_PARAMETER], request=None, responses=OpenApiTypes.OBJECT)
@api_view(['PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def crew_invited(request, user_id):
    """PUT: invite a friend to the viewer's Crew (404 for anyone else). DELETE: withdraw. Both idempotent."""
    change = CrewService.invite if request.method == 'PUT' else CrewService.withdraw
    return _change_crew(request, change, user_id)


@extend_schema(parameters=[TODAY_PARAMETER], request=None, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def accept_crew_invitation(request, crew_id):
    """Join (idempotent). 404 without an invitation, 400 `crew_full` / `in_another_crew` (the invitation stays)."""
    return _change_crew(request, CrewService.accept, crew_id, _crew_today(request))


@extend_schema(parameters=[TODAY_PARAMETER], request=None, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def decline_crew_invitation(request, crew_id):
    """Silent and idempotent; a member may invite the user again."""
    return _change_crew(request, CrewService.decline, crew_id)


@extend_schema(parameters=[TODAY_PARAMETER], request=ProposeChallengeSerializer, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def crew_challenges(request):
    """
    Propose `{kind: days|sets, amount, muscle_group (sets only)}` and be in it (201): Monday to Wednesday for this
    week, else for the next. 400 `already_one` when that week has one. 404 without a Crew.
    """
    serializer = ProposeChallengeSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    return _change_crew(
        request, CrewChallengeService.propose, serializer.validated_data, _crew_today(request), status=201)


@extend_schema(parameters=[TODAY_PARAMETER], request=None, responses=OpenApiTypes.OBJECT)
@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def crew_challenge(request, challenge_id):
    """Take back one's own challenge while nobody else is in it, else 400 `cannot_take_back`. 404 as for `me/`."""
    return _change_crew(request, CrewChallengeService.take_back, challenge_id, _crew_today(request))


@extend_schema(parameters=[TODAY_PARAMETER], request=None, responses=OpenApiTypes.OBJECT)
@api_view(['POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def crew_challenge_me(request, challenge_id):
    """
    POST: join, until Thursday of its week (400 `too_late`); idempotent. DELETE: leave; the last one out ends it.
    404 for any challenge that isn't the viewer's own Crew's, existing or not.
    """
    if request.method == 'POST':
        return _change_crew(request, CrewChallengeService.join, challenge_id, _crew_today(request))
    return _change_crew(request, CrewChallengeService.leave, challenge_id, _crew_today(request))


@extend_schema(parameters=[TODAY_PARAMETER], request=None, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def hide_crew_challenge(request, challenge_id):
    """"Not now": `hidden` is true for this user, for challenges of that week. Idempotent; 404 as for `me/`."""
    return _change_crew(request, CrewChallengeService.hide, challenge_id, _crew_today(request))


@extend_schema(request=None, responses={204: None})
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def dismiss_crew_start(request):
    """"Not now" on the card to start a Crew: `suggest_start` stays false for this user. 204."""
    CrewService.dismiss_start(request.user)
    return Response(status=204)


# --- Week recap ("Your week"): private, computed on read ---

def _recap_monday(raw):
    """The Monday in the path that names a week; anything else names none."""
    try:
        monday = date.fromisoformat(raw)
    except ValueError:
        raise Http404
    if monday.weekday() != 0:
        raise Http404
    return monday


@extend_schema(parameters=[TODAY_PARAMETER], responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def week_recaps(request):
    """`{recaps: [{starts_on, finished, trained_days, workouts}]}`: the newest 26 weeks with a workout."""
    today = parse_today(request.query_params, changing=True)
    return Response({'recaps': WeekRecapService.recent(request.user, today)})


@extend_schema(parameters=[TODAY_PARAMETER], responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def week_recap(request, monday):
    """One week (see WeekRecapService.recap). 404 for a week without a workout or one that hasn't begun."""
    today = parse_today(request.query_params, changing=True)
    recap = WeekRecapService.recap(request.user, _recap_monday(monday), today)
    if recap is None:
        raise Http404
    return Response(recap)


@extend_schema(parameters=[TODAY_PARAMETER], responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def week_recap_card(request):
    """Home's card, `{starts_on, finished, lead, trained_days}`, or null when there is none to show."""
    today = parse_today(request.query_params, changing=True)
    # a Response would send None as an empty body
    return JsonResponse(WeekRecapService.card(request.user, today), safe=False)


@extend_schema(request=None, parameters=[TODAY_PARAMETER], responses={204: None})
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def dismiss_week_recap(request, monday):
    """Put Home's card for that week away, on every device. 204; 404 for a week that hasn't begun."""
    today = parse_today(request.query_params, changing=True)
    if not WeekRecapService.dismiss(request.user, _recap_monday(monday), today):
        raise Http404
    return Response(status=204)


# --- Notifications (push) ---

def _validated(serializer_class, request):
    serializer = serializer_class(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def push(request):
    """
    `{available, public_key, settings: {comments, requests, reactions}}`. Without keys on the server `available` is
    false and `public_key` null; nothing here is an error then.
    """
    return Response(PushService.overview(request.user))


@extend_schema(request=NotificationSettingsSerializer, responses=OpenApiTypes.OBJECT)
@api_view(['PUT'])
@permission_classes([IsAuthenticated])
def push_settings(request):
    """The switches sent change, for all the user's devices. Answers as `push`."""
    PushService.change_settings(request.user, _validated(NotificationSettingsSerializer, request))
    return Response(PushService.overview(request.user))


@extend_schema(request=PushSubscriptionSerializer, responses=OpenApiTypes.OBJECT)
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def push_subscribe(request):
    """Notifications on for this device (idempotent; it moves from another user). Answers as `push`."""
    device = _validated(PushSubscriptionSerializer, request)
    PushService.register(request.user, device['endpoint'], time_zone=device['time_zone'], **device['keys'])
    return Response(PushService.overview(request.user))


@extend_schema(request=PushEndpointSerializer, responses={204: None})
@api_view(['POST'])
@permission_classes([IsAuthenticated])
def push_unsubscribe(request):
    """Notifications off for this device of the user's; also before logging out. Idempotent, 204."""
    PushService.remove(request.user, _validated(PushEndpointSerializer, request)['endpoint'])
    return Response(status=204)

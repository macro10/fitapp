from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from ...analytics import get_weekly_volume_data, parse_day_range, parse_today
from ...services.best_lifts_service import BestLiftsService
from ...services.muscle_balance_service import MUSCLE_GROUPS
from ...services.muscle_group_service import MuscleGroupService
from ...services.set_goal_service import SetGoalService

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def weekly_volume_analytics(request):
    data = get_weekly_volume_data(request.user, *parse_day_range(request.query_params))

    return Response({
        'weekly_volumes': data
    })


@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    responses=OpenApiTypes.OBJECT,
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def muscle_balance(request):
    """
    `?today=` (local date): `{groups: [{muscle_group, recent_sets, usual_sets | null, last_trained | null,
    days_since | null, state: above|usual|less|resting|none|new, level: focus|normal|maintain|off, goal (sets in
    7 days) | null, suggested}], order: [muscle_group], next_area: muscle_group | null}`. `groups`: always the six in the
    same order; `order`: what to train first. `suggested`: not picked by the user, but from their
    history (Normal until there is enough of it).
    """
    return Response(SetGoalService.overview(request.user, parse_today(request.query_params)))


@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    responses=OpenApiTypes.OBJECT,
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def area(request, group):
    """
    The Area page of one muscle group, `?today=` (local date): `{muscle_group, state, recent_sets, usual_sets | null,
    weeks: [{ends_on, sets}]}`. State and both set counts as on the Muscle balance card (last 7 days against the
    usual); weeks: 8 windows of 7 days, oldest first, the last one ends today (= recent_sets). Unknown group: 404.
    lifts: the group's strength exercises done in the last 26 weeks, most recently done first: `[{exercise_id, name,
    is_custom, best_set: {weight, weight_unit, reps, uses_body_weight} (latest session, as entered), last_done,
    trend: rising|stalled|falling|unknown|old (last done 8+ weeks ago)}]`.
    weekly_sets: `{level: focus|normal|maintain|off, goal: sets | null (off), weeks: [{starts_on, ends_on, sets}] (12
    windows of 7 days, oldest first, the last ends today), met: weeks that reached the goal | null (off)}`; level, goal
    and the last sets as in the muscle balance answer.
    strength: `{main_lift: {3m, 6m, 1y: exercise_id | null}, lifts: [{exercise_id, name, body_weight_share, status:
    counted|new|older, sessions, last_day, best_set, best_by_reps: [{reps, set | null, record}], sets: [set],
    periods: {3m, 6m, 1y: {then, now, change (0.07 = 7% up), sessions, scale: weight|load (lb)|reps, points: [{day,
    set (place in sets), value, record}]}} | null unless counted}]}`; a set = `{weight, reps, weight_unit (as entered),
    uses_body_weight, body_weight_used, body_weight_used_unit, workout_day}`.
    """
    if group not in MUSCLE_GROUPS:
        raise NotFound("Unknown muscle group.")
    return Response(MuscleGroupService.area(request.user, group, parse_today(request.query_params)))


@extend_schema(
    parameters=[OpenApiParameter('today', OpenApiTypes.DATE, description="The user's local date")],
    responses=OpenApiTypes.OBJECT,
)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def best_lifts(request):
    """
    `?today=` (local date): the user's best real sets, one row per exercise, best first. `lifts`: every Heaviest
    Lift. `bodyweight` (kind added|reps) and `cardio`: at most 3 each. Rows: `{exercise_id, exercise_name,
    set: {weight, reps, weight_unit} as entered, workout_day, is_new}`; cardio rows have `entry: {distance,
    distance_unit, duration_sec}` instead of a set. `lifts` rows also have `milestone: {kind: body_weight|plates
    (on each side), value}`, or null. It tells the user's body weight ratio: private, never on a social payload.
    """
    return Response(BestLiftsService.overview(request.user, parse_today(request.query_params)))

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from ...analytics import get_weekly_volume_data, parse_day_range, parse_today
from ...services.best_lifts_service import BestLiftsService
from ...services.muscle_balance_service import MuscleBalanceService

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
    days_since | null, state: above|usual|less|resting|none|new}]}`, always the six groups in the same order.
    """
    return Response({'groups': MuscleBalanceService.overview(request.user, parse_today(request.query_params))})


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

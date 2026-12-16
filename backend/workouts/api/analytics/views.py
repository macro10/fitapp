from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from ...analytics import get_weekly_volume_data, parse_day_range, parse_today
from ...services.muscle_balance_service import MuscleBalanceService
from ...services.recent_records_service import RecentRecordsService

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


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(['GET'])
@permission_classes([IsAuthenticated])
def recent_records(request):
    """
    The newest PRs across exercises, at most 8, one per exercise per workout: `{records: [{exercise_id,
    exercise_name, kind, value, previous_best, unit, set: {weight, reps, weight_unit} as entered | null for
    cardio, workout_id, workout_day}]}`. Kinds, values and units as in an exercise's records.
    """
    return Response({'records': RecentRecordsService.newest(request.user)})

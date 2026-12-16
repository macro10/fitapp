from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from ...analytics import get_weekly_volume_data, parse_day_range

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def weekly_volume_analytics(request):
    data = get_weekly_volume_data(request.user, *parse_day_range(request.query_params))

    return Response({
        'weekly_volumes': data
    })

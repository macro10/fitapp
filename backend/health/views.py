import json
import time

from django.conf import settings
from django.core.cache import cache
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication

from . import services

MAX_BODY_BYTES = 16 * 1024
WINDOW_SEC = 3600
DEFAULT_LIMITS = {'errors_user': 120, 'errors_anon': 30, 'screens': 240}  # per hour


def _allowed(scope, ident):
    """Fixed-window counter in the cache. A cache failure never blocks a request."""
    limit = {**DEFAULT_LIMITS, **getattr(settings, 'HEALTH_SIGNALS_LIMITS', {})}[scope]
    key = f'health:limit:{scope}:{ident}:{int(time.time()) // WINDOW_SEC}'
    try:
        cache.add(key, 0, WINDOW_SEC)
        return cache.incr(key) <= limit
    except Exception:
        return True


def _json_object(request):
    """The body as a dict, or None when it is too big or not a JSON object."""
    try:
        if int(request.META.get('CONTENT_LENGTH') or 0) > MAX_BODY_BYTES:
            return None
        body = request.body
        if len(body) > MAX_BODY_BYTES:
            return None
        data = json.loads(body)
    except Exception:
        return None
    return data if isinstance(data, dict) else None


class LenientJWTAuthentication(JWTAuthentication):
    """A missing, expired or broken token means anonymous here, never a 401."""

    def authenticate(self, request):
        try:
            return super().authenticate(request)
        except Exception:
            return None


class ErrorReportView(APIView):
    """POST { message, stack?, route, kind, status? } -> 204, whatever was sent."""
    authentication_classes = [LenientJWTAuthentication]
    permission_classes = [AllowAny]
    schema = None

    def post(self, request):
        if not settings.HEALTH_SIGNALS:
            return Response(status=204)
        try:
            user = request.user if request.user.is_authenticated else None
            # One bucket for everyone who is not signed in: nothing a client sends
            # (X-Forwarded-For, any header) gets it a bucket of its own, and no address is read.
            if user is None and not _allowed('errors_anon', 'all'):
                return Response(status=429)
            if user is not None and not _allowed('errors_user', user.pk):
                return Response(status=204)
            data = _json_object(request)
            if data is not None:
                services.record_frontend_error(data, user, request.META.get('HTTP_USER_AGENT', ''))
        except Exception:
            pass
        return Response(status=204)


class ScreenViewsView(APIView):
    """POST { views: [{ route, count }] } -> 204. Counted per user per New York day."""
    permission_classes = [IsAuthenticated]
    schema = None

    def post(self, request):
        if not settings.HEALTH_SIGNALS:
            return Response(status=204)
        try:
            if _allowed('screens', request.user.pk):
                data = _json_object(request)
                if data is not None:
                    services.record_screens(request.user, data.get('views'))
        except Exception:
            pass
        return Response(status=204)

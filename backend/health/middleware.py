import sys
from time import monotonic

from django.conf import settings

from . import services
from .routes import backend_route


class HealthSignalsMiddleware:
    """Times every /api/ request into RouteDay (one query). Last in MIDDLEWARE.

    Skips /api/health/ itself; admin and static are not under /api/. Never changes a response.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path
        if not settings.HEALTH_SIGNALS or not path.startswith('/api/') or path.startswith('/api/health/'):
            return self.get_response(request)
        started = monotonic()
        response = self.get_response(request)
        try:
            ms = round((monotonic() - started) * 1000)
            services.record_request(request.method, backend_route(request), ms, response.status_code)
        except Exception:
            pass
        return response


RECORDED = '_health_signals_recorded'


def record_exception(sender, request=None, **kwargs):
    """got_request_exception: plain Django views. DRF views never get here (see record_view_exception)."""
    if request is not None:
        record_view_exception(request, sys.exc_info()[1])


def record_view_exception(request, exc):
    """An unexpected exception of a view becomes a backend ErrorGroup. Never raises.

    Called by the signal above and by the DRF exception handler
    (workouts/exceptions/handlers.py), which answers 500 itself so the signal never fires
    for DRF views. The exception is marked, so it is counted once whoever sees it first.
    """
    try:
        if not settings.HEALTH_SIGNALS or exc is None or getattr(exc, RECORDED, False):
            return
        setattr(exc, RECORDED, True)
        django_request = getattr(request, '_request', request)
        try:  # the DRF request knows the JWT user; reading it can raise
            user = request.user if request.user.is_authenticated else None
        except Exception:
            user = None
        services.record_backend_error(
            exc, backend_route(django_request), user, django_request.META.get('HTTP_USER_AGENT', ''))
    except Exception:
        pass

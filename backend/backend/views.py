from django.conf import settings
from django.http import Http404, HttpResponse
from django.views.decorators.http import require_safe
from django.views.generic import TemplateView


class FrontendAppView(TemplateView):
    template_name = "index.html"


@require_safe
def service_worker(request):
    """
    The app's service worker. At the root, as it may only act for pages below its own address, and never from a cache, so
    that a new one is picked up at once.
    """
    try:
        script = settings.SERVICE_WORKER_FILE.read_bytes()
    except FileNotFoundError:
        raise Http404
    return HttpResponse(script, content_type='text/javascript', headers={'Cache-Control': 'no-cache'})

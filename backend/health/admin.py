"""Health signals in the Django admin: read-only lists and the Health summary page (staff only)."""
from django.contrib import admin
from django.template.response import TemplateResponse

from .models import ErrorGroup, RouteDay, ScreenDay
from .summary import build_summary

# The admin index with a link to the summary on top (extends the stock admin/index.html).
admin.site.index_template = 'admin/health/index.html'


class ReadOnlyAdmin(admin.ModelAdmin):
    """Health signals are written by the app only: staff can look, nothing else."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ErrorGroup)
class ErrorGroupAdmin(ReadOnlyAdmin):
    list_display = ('message', 'source', 'kind', 'route', 'count', 'last_seen', 'release')
    list_filter = ('source', 'last_seen')
    ordering = ('-last_seen',)


@admin.register(ScreenDay)
class ScreenDayAdmin(ReadOnlyAdmin):
    list_display = ('date', 'route', 'user', 'views')
    list_filter = ('date', 'route')
    list_select_related = ('user',)
    ordering = ('-date', 'route')


@admin.register(RouteDay)
class RouteDayAdmin(ReadOnlyAdmin):
    list_display = ('date', 'method', 'route', 'count', 'average_ms', 'max_ms', 'slow_count', 'error_count')
    list_filter = ('date', 'method')
    ordering = ('-total_ms',)

    @admin.display(description='Avg ms')
    def average_ms(self, obj):
        return round(obj.total_ms / obj.count) if obj.count else 0


def summary_view(request):
    """/admin/health/summary/ (wrapped in `admin.site.admin_view` in backend/urls.py: staff only)."""
    context = {**admin.site.each_context(request), 'title': 'Health', 'summary': build_summary()}
    return TemplateResponse(request, 'admin/health/summary.html', context)

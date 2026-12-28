from django.contrib import admin
from django.template.response import TemplateResponse

from .models import Exercise, Workout, PerformedExercise, WorkoutTemplate, TemplateExercise
from .strength_check import build_check

@admin.register(Exercise)
class ExerciseAdmin(admin.ModelAdmin):
    list_display = ('name', 'muscle_group', 'is_custom', 'owner')
    list_filter = ('muscle_group', 'level', 'category', 'equipment', 'is_custom')
    search_fields = ('name',)

@admin.register(Workout)
class WorkoutAdmin(admin.ModelAdmin):
    list_display = ('user', 'date', 'name', 'total_volume')
    list_filter = ('user', 'date')
    search_fields = ('name',)

@admin.register(PerformedExercise)
class PerformedExerciseAdmin(admin.ModelAdmin):
    list_display = ('workout', 'exercise', 'sets')
    list_filter = ('workout', 'exercise')


class TemplateExerciseInline(admin.TabularInline):
    model = TemplateExercise
    extra = 0

@admin.register(WorkoutTemplate)
class WorkoutTemplateAdmin(admin.ModelAdmin):
    list_display = ('name', 'user', 'created_at')
    list_filter = ('user',)
    search_fields = ('name',)
    inlines = [TemplateExerciseInline]


def strength_check_view(request):
    """/admin/strength-check/ (wrapped in `admin.site.admin_view` in backend/urls.py: staff only). Always the signed-in
    user's own history: nothing in the request can name another user."""
    context = {**admin.site.each_context(request), 'title': 'Strength check', 'check': build_check(request.user)}
    return TemplateResponse(request, 'admin/strength_check.html', context)

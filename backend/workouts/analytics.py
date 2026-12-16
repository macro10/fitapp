# backend/workouts/analytics.py

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone as dt_timezone
from django.db.models import Min
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from .models import Workout, fallback_workout_day
from .services.habit_goal_service import monday_of
from .services.performed_exercise_service import volume_lb

def calculate_volume_per_set(performed_exercise):
    """Volume (Σ reps × load) of a performed exercise, in lb (load definition: performed_exercise_service)."""
    return volume_lb(performed_exercise)


def workout_volume_lb(performed_exercises):
    """A workout's total volume in lb, rounded to a whole number (as stored in `total_volume`)."""
    return round(sum(calculate_volume_per_set(pe) for pe in performed_exercises))

EARLIEST_END = date(2000, 1, 1)
MAX_DAYS_AHEAD = 366  # roomy, so a device with a wrong clock still gets its chart


def _parse_day(raw, name):
    """A calendar date from a query param: a date ("2026-12-16") or, from older clients, a timestamp."""
    try:
        when = datetime.fromisoformat(raw.replace('Z', '+00:00'))
        return when.date() if timezone.is_naive(when) else fallback_workout_day(when)
    except (ValueError, OverflowError):
        raise ValidationError({name: 'Use a date like 2026-12-16.'})


def _parse_today(params, name):
    """The user's local today from a query param; default: today in New York."""
    today = fallback_workout_day(timezone.now())
    day = params.get(name)
    day = _parse_day(day, name) if day else today
    if not EARLIEST_END <= day <= today + timedelta(days=MAX_DAYS_AHEAD):
        raise ValidationError({name: 'Use a date between 2000 and a year from now.'})
    return day


def parse_today(params, changing=False):
    """The user's local date from `today`. `changing` data takes only a date that is today somewhere on Earth."""
    today = _parse_today(params, 'today')
    if changing and abs(today - timezone.now().astimezone(dt_timezone.utc).date()) > timedelta(days=1):
        raise ValidationError({'today': "This doesn't match the current date."})
    return today


def parse_day_range(params):
    """(start, end) dates from `start_date` / `end_date`. `end_date` should be the user's local today;
    default: the last 180 days up to today in New York."""
    end = _parse_today(params, 'end_date')
    start = params.get('start_date')
    return (_parse_day(start, 'start_date') if start else end - timedelta(days=180)), end


def _workouts_by_week(user, start_day, end_day, workouts):
    """
    [(week key "2026-W51", [workout])] oldest first: every Monday-to-Sunday week the range touches, whole,
    by Workout Day (ADR 0005). Weeks without workouts are kept, except those before the user's first one.
    """
    first_day = Workout.objects.filter(user=user).aggregate(first=Min('workout_day'))['first']
    if first_day is None:
        return []
    monday = monday_of(max(start_day, first_day))
    end = monday_of(end_day) + timedelta(days=6)
    by_monday = defaultdict(list)
    for workout in workouts.filter(user=user, workout_day__range=(monday, end)):
        by_monday[monday_of(workout.workout_day)].append(workout)
    weeks = []
    while monday <= end:
        year, week, _ = monday.isocalendar()
        weeks.append((f"{year}-W{week:02d}", by_monday[monday]))
        monday += timedelta(days=7)
    return weeks


def get_weekly_volume_data(user, start_day, end_day):
    """Volume (lb) per week, empty weeks as zero (see _workouts_by_week)."""
    workouts = Workout.objects.prefetch_related('performed_exercises__exercise')
    data = []
    for week, in_week in _workouts_by_week(user, start_day, end_day, workouts):
        total = sum(calculate_volume_per_set(pe) for w in in_week for pe in w.performed_exercises.all())
        data.append({
            'week': week,
            'avgVolumePerWorkout': round(total / len(in_week), 2) if in_week else 0,
            'totalVolume': round(total, 2),
            'workoutCount': len(in_week),
        })
    return data

def get_top_workouts_by_volume(user, limit=5):
    """Get the top workouts by total volume for a user"""
    workouts = Workout.objects.filter(user=user).prefetch_related('performed_exercises__exercise')
    
    # Calculate volume for each workout
    workout_volumes = []
    for workout in workouts:
        total_volume = 0
        for performed_exercise in workout.performed_exercises.all():
            total_volume += calculate_volume_per_set(performed_exercise)
            
        workout_volumes.append({
            'id': workout.id,
            'date': workout.date,
            'workout_day': workout.workout_day,
            'name': workout.name,
            'total_volume': round(total_volume),
            'exercise_count': workout.performed_exercises.count()
        })
    
    # Sort by volume and get top N
    sorted_workouts = sorted(workout_volumes, key=lambda x: x['total_volume'], reverse=True)[:limit]
    
    return sorted_workouts

def get_weekly_workout_frequency(user, start_day, end_day):
    """Workouts per week, empty weeks as zero (see _workouts_by_week)."""
    weeks = _workouts_by_week(user, start_day, end_day, Workout.objects.only('workout_day'))
    return [{'week': week, 'workoutCount': len(in_week)} for week, in_week in weeks]

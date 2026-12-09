# backend/workouts/analytics.py

from datetime import datetime, timedelta
from django.db.models import F, Sum
from django.db.models.functions import ExtractWeek, ExtractYear
from django.utils import timezone
from .models import Workout, PerformedExercise, to_lb

def calculate_volume_per_set(performed_exercise):
    """Volume (Σ reps × weight) of a performed exercise, in lb: kg rows are converted first (ADR 0002)."""
    reps_per_set = performed_exercise.reps_per_set or []
    weights = performed_exercise.weights_per_set or [0] * len(reps_per_set)
    unit = getattr(performed_exercise, 'weight_unit', None)
    volume = 0
    for reps, weight in zip(reps_per_set, weights):
        volume += (reps or 0) * to_lb(weight or 0, unit)  # handle None weights as 0
    return volume


def workout_volume_lb(performed_exercises):
    """A workout's total volume in lb, rounded to a whole number (as stored in `total_volume`)."""
    return round(sum(calculate_volume_per_set(pe) for pe in performed_exercises))

def get_weekly_volume_data(user, start_date=None, end_date=None):
    """Get weekly workout volume data for a user"""
    # Default to last 6 months if no dates provided
    if not end_date:
        end_date = timezone.now()
    if not start_date:
        start_date = end_date - timedelta(days=180)

    # Get all workouts in date range
    workouts = Workout.objects.filter(
        user=user,
        date__range=(start_date, end_date)
    ).prefetch_related('performed_exercises')

    # Initialize weekly volume dictionary
    weekly_volumes = {}

    for workout in workouts:
        # Get the ISO week number and year
        year = workout.date.isocalendar()[0]
        week = workout.date.isocalendar()[1]
        week_key = f"{year}-W{week:02d}"

        # Calculate total volume for this workout
        workout_volume = 0
        for performed_exercise in workout.performed_exercises.all():
            workout_volume += calculate_volume_per_set(performed_exercise)

        # Add to weekly totals and count
        if week_key not in weekly_volumes:
            weekly_volumes[week_key] = {
                'total_volume': 0,
                'workout_count': 0
            }
        weekly_volumes[week_key]['total_volume'] += workout_volume
        weekly_volumes[week_key]['workout_count'] += 1

    # Calculate averages and format response
    formatted_data = []
    for week_key, data in sorted(weekly_volumes.items()):
        avg_volume = data['total_volume'] / data['workout_count']
        formatted_data.append({
            'week': week_key,
            'avgVolumePerWorkout': round(avg_volume, 2),
            'totalVolume': round(data['total_volume'], 2),
            'workoutCount': data['workout_count']
        })

    return formatted_data

def get_top_workouts_by_volume(user, limit=5):
    """Get the top workouts by total volume for a user"""
    workouts = Workout.objects.filter(user=user).prefetch_related('performed_exercises')
    
    # Calculate volume for each workout
    workout_volumes = []
    for workout in workouts:
        total_volume = 0
        for performed_exercise in workout.performed_exercises.all():
            total_volume += calculate_volume_per_set(performed_exercise)
            
        workout_volumes.append({
            'id': workout.id,
            'date': workout.date,
            'name': workout.name,
            'total_volume': round(total_volume),
            'exercise_count': workout.performed_exercises.count()
        })
    
    # Sort by volume and get top N
    sorted_workouts = sorted(workout_volumes, key=lambda x: x['total_volume'], reverse=True)[:limit]
    
    return sorted_workouts

def get_weekly_workout_frequency(user, start_date=None, end_date=None):
    """Get weekly workout frequency (count of workouts) for a user"""
    if not end_date:
        end_date = timezone.now()
    if not start_date:
        start_date = end_date - timedelta(days=180)

    workouts = Workout.objects.filter(
        user=user,
        date__range=(start_date, end_date)
    ).only('date')

    weekly_counts = {}
    for workout in workouts:
        year, week, _ = workout.date.isocalendar()
        week_key = f"{year}-W{week:02d}"
        weekly_counts[week_key] = weekly_counts.get(week_key, 0) + 1

    # Format and sort by week key ascending
    formatted = []
    for week_key, count in sorted(weekly_counts.items()):
        formatted.append({
            'week': week_key,
            'workoutCount': count,
        })
    return formatted
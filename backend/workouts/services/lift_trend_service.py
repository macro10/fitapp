"""Lift Trend and projected month of one exercise (pure functions, nothing stored).

`points`: each workout's best Estimated 1RM, `{workout_day, value (lb)}`, any order. `today` is the user's local
date; points after it are ignored.
"""
from datetime import timedelta

from .records_service import beats_weight

RECENT_DAYS = 28
LINE_DAYS = 84
FALLING_SHARE = 0.95  # of the earlier best, or less
MIN_FALLING_WORKOUTS = 2  # one light day is not a fall
MIN_STALLED_WORKOUTS = 3
MIN_PROJECTION_WORKOUTS = 4
MAX_PROJECTION_DAYS = 365


def last_days(points, today, days):
    """The points of the `days` days up to and including `today`, oldest first."""
    start = today - timedelta(days=days)
    return sorted((p for p in points if start < p['workout_day'] <= today), key=lambda p: p['workout_day'])


def lift_trend(points, today):
    """'rising' | 'stalled' | 'falling' | 'unknown': the last four weeks' best against the eight weeks before.
    Nothing older counts, so someone back from a long layoff is judged by the return, not by an old best."""
    recent = [p['value'] for p in last_days(points, today, RECENT_DAYS)]
    earlier = [
        p['value'] for p in last_days(points, today, LINE_DAYS)
        if p['workout_day'] <= today - timedelta(days=RECENT_DAYS)
    ]
    if not recent or not earlier:
        return 'unknown'
    if beats_weight(max(recent), max(earlier)):
        return 'rising'
    if len(recent) >= MIN_FALLING_WORKOUTS and max(recent) <= max(earlier) * FALLING_SHARE:
        return 'falling'
    return 'stalled' if len(recent) >= MIN_STALLED_WORKOUTS else 'unknown'


def projected_day(points, today, target):
    """When a straight line through the last 12 weeks reaches `target` (lb), or None when the data doesn't
    support a date: too few workouts, not Rising, no upward line, its estimate already reached, or over 12 months away."""
    line = last_days(points, today, LINE_DAYS)
    if target is None or len(line) < MIN_PROJECTION_WORKOUTS or lift_trend(points, today) != 'rising':
        return None
    days = [(p['workout_day'] - today).days for p in line]  # today = 0
    mean_day = sum(days) / len(days)
    mean_value = sum(p['value'] for p in line) / len(line)
    spread = sum((day - mean_day) ** 2 for day in days)
    if spread == 0:
        return None
    slope = sum((day - mean_day) * (p['value'] - mean_value) for day, p in zip(days, line)) / spread
    value_today = mean_value - slope * mean_day
    if slope <= 0 or value_today >= target or max(p['value'] for p in line) >= target:
        return None
    days_left = (target - value_today) / slope
    return today + timedelta(days=days_left) if days_left <= MAX_PROJECTION_DAYS else None


def deadline_outlook(projected, deadline, today):
    """'ahead' (by the deadline, to the day) | 'behind' | None without a projection or an upcoming deadline."""
    if projected is None or deadline is None or deadline < today:
        return None
    return 'ahead' if projected <= deadline else 'behind'


def trend_fields(points, today, target, deadline):
    """What a Strength Goal shows of its exercise's trend."""
    projected = projected_day(points, today, target)
    return {
        'trend': lift_trend(points, today),
        'projected_month': projected and projected.strftime('%Y-%m'),
        'deadline_outlook': deadline_outlook(projected, deadline, today),
        'points': last_days(points, today, LINE_DAYS),
    }

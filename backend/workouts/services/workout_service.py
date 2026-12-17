import hashlib
import json
from ..models import PerformedExercise, Workout
from django.contrib.auth.models import User
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from typing import List
from ..analytics import workout_volume_lb
from ..exceptions.exceptions import WorkoutNotFoundError, WorkoutPermissionError
from .performed_exercise_service import body_weight_snapshot, snapshot_fields
from .strength_goal_service import StrengthGoalService

ROW_FIELDS = (
    'exercise_id', 'sets', 'reps_per_set', 'weights_per_set', 'superset_group', 'duration_sec', 'distance',
    'distance_unit', 'weight_unit', 'body_weight_used', 'body_weight_used_unit',
)


class WorkoutChanged(Exception):
    """The workout is no longer the version a change was made on."""


def workout_version(workout):
    """Opaque text that differs whenever the workout's name or rows do. Worked out, not stored, so that no way
    of changing a workout can forget it."""
    rows = [[pe.id, *(getattr(pe, field) for field in ROW_FIELDS)] for pe in workout.performed_exercises.all()]
    content = json.dumps([workout.name, rows], cls=DjangoJSONEncoder, sort_keys=True)
    return hashlib.sha256(content.encode()).hexdigest()[:32]


class WorkoutService:
    @staticmethod
    def locked(workouts):
        """The queryset, locking its workouts until the transaction ends. Everything that changes a saved workout
        or its rows locks it before anything else (Strength Goals come after), then reads what it changes.
        `no_key`: a reaction, a comment or a goal may still point to the workout meanwhile."""
        return workouts.select_for_update(of=('self',), no_key=True)

    @staticmethod
    @transaction.atomic
    def replace_contents(workout, name, items):
        """Give a locked workout this name and exactly these rows, in this order. An item with the `id` of a row
        changes that row, which keeps its Body Weight Used unless it gets another exercise (ADR 0003).

        Rows are ordered by id, so from the first new or moved up item on they are saved as new rows."""
        rows = {pe.id: pe for pe in workout.performed_exercises.all()}
        exercise_ids = {pe.exercise_id for pe in rows.values()} | {item['exercise'].id for item in items}
        StrengthGoalService.lock_goals(workout.user, exercise_ids)
        entry = body_weight_snapshot(workout.user, workout.workout_day)

        kept, added = [], []
        for item in items:
            row = rows.get(item.get('id'))
            performed = PerformedExercise(workout=workout, **{k: v for k, v in item.items() if k != 'id'})
            snapshot = snapshot_fields(performed.exercise, entry)
            if row and row.exercise_id == performed.exercise_id:
                snapshot = {field: getattr(row, field) for field in snapshot}
            for field, value in snapshot.items():
                setattr(performed, field, value)
            if row and not added and (not kept or row.id > kept[-1].id):
                performed.id = row.id
                kept.append(performed)
            else:
                added.append(performed)
        workout.performed_exercises.exclude(pk__in=[pe.id for pe in kept]).delete()
        PerformedExercise.objects.bulk_update(kept, ROW_FIELDS)
        PerformedExercise.objects.bulk_create(added)

        workout.name = name
        workout.total_volume = workout_volume_lb(kept + added)
        workout.save(update_fields=['name', 'total_volume'])
        reached = StrengthGoalService.sync_reached(workout.user, exercise_ids)
        workout = WorkoutService.get_user_workouts(workout.user).get(pk=workout.pk)  # as stored, in stored order
        workout.reached_goals = [goal for goal in reached if goal.reached_workout_id == workout.id]
        return workout

    @staticmethod
    def get_user_workouts(user: User) -> List[Workout]:
        """
        Get all workouts for a specific user
        """
        return Workout.objects.filter(user=user).prefetch_related('performed_exercises__exercise')
    
    @staticmethod
    def create_workout(user: User, data: dict) -> Workout:
        """
        Create a new workout for a user
        """
        return Workout.objects.create(user=user, **data)
    
    @staticmethod
    def get_workout_by_id(workout_id: int, user: User) -> Workout:
        """
        Get a specific workout by ID, ensuring it belongs to the user
        """
        try:
            workout = Workout.objects.get(id=workout_id)
            if workout.user != user:
                raise WorkoutPermissionError()
            return workout
        except Workout.DoesNotExist:
            raise WorkoutNotFoundError()
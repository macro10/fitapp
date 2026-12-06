from collections import defaultdict

from django.db import transaction
from rest_framework import serializers
from .models import Exercise, Workout, PerformedExercise, WorkoutTemplate, TemplateExercise
from .services.exercise_service import ExerciseService
from .services.workout_template_service import WorkoutTemplateService
from django.contrib.auth.models import User

class ExerciseSerializer(serializers.ModelSerializer):
    """
    Serializer for Exercise objects.
    """
    class Meta:
        model = Exercise
        fields = '__all__'
        read_only_fields = ('owner', 'is_custom', 'id')

def validate_superset_groups(items):
    """
    Items sharing a non-null `superset_group` form one superset: it needs 2+ members and
    may not hold the same exercise twice. Group numbers need only be unique per list.
    """
    groups = defaultdict(list)
    for item in items:
        group = item.get('superset_group')
        if group is not None:
            groups[group].append(item['exercise'].id)
    for group, exercise_ids in groups.items():
        if len(exercise_ids) < 2:
            raise serializers.ValidationError(f'Superset {group} needs at least 2 exercises.')
        if len(set(exercise_ids)) != len(exercise_ids):
            raise serializers.ValidationError(f'Superset {group} has the same exercise twice.')
    return items


def _limit_exercises_to_user(serializer, fields):
    request = serializer.context.get('request')
    if request is not None and request.user.is_authenticated:
        # Only global exercises + the user's own custom ones are allowed
        fields['exercise_id'].queryset = ExerciseService.get_user_exercises(request.user)
    return fields


class PerformedExerciseSerializer(serializers.ModelSerializer):
    """
    Serializer for PerformedExercise objects, including nested exercise details.
    Superset grouping is only written with the whole workout (see WorkoutSerializer),
    where it can be validated across members.
    """
    exercise = ExerciseSerializer(read_only=True)
    exercise_id = serializers.PrimaryKeyRelatedField(
        queryset=Exercise.objects.all(), source='exercise', write_only=True
    )

    class Meta:
        model = PerformedExercise
        fields = '__all__'
        read_only_fields = ('superset_group',)


class WorkoutPerformedExerciseSerializer(PerformedExerciseSerializer):
    """A performed exercise nested in a workout payload (its workout is implied)."""
    superset_group = serializers.IntegerField(min_value=1, allow_null=True, required=False)

    class Meta(PerformedExerciseSerializer.Meta):
        read_only_fields = ('workout',)

    def get_fields(self):
        return _limit_exercises_to_user(self, super().get_fields())


class WorkoutSerializer(serializers.ModelSerializer):
    """
    Serializer for Workout objects, including nested performed exercises.
    On create, `performed_exercises` (optional) is saved with the workout in one transaction.
    """
    performed_exercises = WorkoutPerformedExerciseSerializer(many=True, required=False)

    class Meta:
        model = Workout
        fields = '__all__'
        read_only_fields = ('user',)

    def validate_performed_exercises(self, value):
        return validate_superset_groups(value)

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop('performed_exercises', [])
        validated_data['user'] = self.context['request'].user
        workout = super().create(validated_data)
        PerformedExercise.objects.bulk_create([
            PerformedExercise(workout=workout, **item) for item in items
        ])
        return workout

    def update(self, instance, validated_data):
        if 'performed_exercises' in validated_data:
            raise serializers.ValidationError(
                {'performed_exercises': 'Exercises can only be set when creating a workout.'}
            )
        return super().update(instance, validated_data)

class WorkoutSummarySerializer(serializers.ModelSerializer):
    """
    Lightweight serializer for list views when summary=1 is requested.
    Excludes performed_exercises for faster payloads.
    """
    class Meta:
        model = Workout
        fields = ('id', 'date', 'name', 'total_volume')
        read_only_fields = ('id', 'date', 'name', 'total_volume')

class UserRegistrationSerializer(serializers.ModelSerializer):
    """
    Serializer for registering a new user.
    """
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ['id', 'username', 'password']
      
    def create(self, validated_data):
        user = User(username=validated_data['username'])
        user.set_password(validated_data['password'])
        user.save()
        return user


class TemplateExerciseSerializer(serializers.ModelSerializer):
    """
    One exercise slot in a workout template. Read: nested exercise + order.
    Write: exercise_id + target_sets (order comes from list position).
    """
    exercise = ExerciseSerializer(read_only=True)
    exercise_id = serializers.PrimaryKeyRelatedField(
        queryset=Exercise.objects.all(), source='exercise', write_only=True
    )
    target_sets = serializers.IntegerField(min_value=1)
    superset_group = serializers.IntegerField(min_value=1, allow_null=True, required=False)

    class Meta:
        model = TemplateExercise
        fields = ('id', 'exercise', 'exercise_id', 'order', 'target_sets', 'superset_group')
        read_only_fields = ('id', 'order')

    def get_fields(self):
        return _limit_exercises_to_user(self, super().get_fields())


class WorkoutTemplateSerializer(serializers.ModelSerializer):
    """
    Workout template with its ordered exercises.
    """
    exercises = TemplateExerciseSerializer(many=True)

    class Meta:
        model = WorkoutTemplate
        fields = ('id', 'name', 'created_at', 'exercises')
        read_only_fields = ('id', 'created_at')

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError('Name is required.')
        return value

    def validate_exercises(self, value):
        if not value:
            raise serializers.ValidationError('A template needs at least one exercise.')
        return validate_superset_groups(value)

    def create(self, validated_data):
        return WorkoutTemplateService.create_template(
            user=validated_data['user'],
            name=validated_data['name'],
            items=validated_data['exercises'],
        )


class ExerciseHistorySessionSerializer(serializers.ModelSerializer):
    """One past session of an exercise, with its workout's date."""
    workout_id = serializers.IntegerField(read_only=True)
    date = serializers.DateTimeField(source='workout.date', read_only=True)

    class Meta:
        model = PerformedExercise
        fields = ['id', 'workout_id', 'date', 'sets', 'reps_per_set', 'weights_per_set']

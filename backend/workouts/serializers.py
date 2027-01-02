from datetime import timedelta, timezone as dt_timezone
from collections import defaultdict
from decimal import Decimal
from zoneinfo import available_timezones

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from .models import SetGoal, CrewChallenge, Kudos, WorkoutComment, Exercise, Workout, PerformedExercise, WorkoutTemplate, TemplateExercise, UserProfile, BodyWeightEntry, FriendRequest, StrengthGoal, GENDERS, WEIGHT_UNITS, fallback_workout_day
from .analytics import workout_volume_lb
from .services.comment_service import clean_comment_text
from .services.exercise_service import ExerciseService
from .services.feed_service import shown_saved_at
from .services.muscle_balance_service import trained_groups
from .services.push_client import decode_key, is_public_key, is_push_service
from .services.performed_exercise_service import body_weight_snapshot, snapshot_fields, visible_volume_lb
from .services.workout_service import WorkoutChanged, WorkoutService, workout_version
from .services.workout_template_service import WorkoutTemplateService
from .services.strength_goal_service import StrengthGoalService
from django.contrib.auth.models import User

class ExerciseSerializer(serializers.ModelSerializer):
    """
    Serializer for Exercise objects.
    """
    has_how_to = serializers.BooleanField(read_only=True)

    class Meta:
        model = Exercise
        fields = '__all__'
        read_only_fields = ('owner', 'is_custom', 'id')

    def validate_category(self, value):
        # Exercise Kind (cardio vs strength) is fixed once created: logged entries depend on it
        if self.instance is not None and value != self.instance.category:
            raise serializers.ValidationError("An exercise's category can't be changed.")
        return value

    def validate_body_weight_share(self, value):
        # Body Weight Share is set on create only (range/step via the model validators): past loads depend on it
        if self.instance is not None and value != self.instance.body_weight_share:
            raise serializers.ValidationError("An exercise's body weight share can't be changed.")
        return value

    def validate(self, attrs):
        category = attrs.get('category', getattr(self.instance, 'category', 'strength'))
        if category == 'cardio' and attrs.get('body_weight_share') is not None:
            raise serializers.ValidationError(
                {'body_weight_share': 'A cardio exercise cannot be a bodyweight exercise.'})
        return attrs


class ExerciseSummarySerializer(ExerciseSerializer):
    """An exercise in a list or inside a workout: the How to itself comes with the single exercise."""
    class Meta(ExerciseSerializer.Meta):
        fields = None
        exclude = ('instructions', 'images', 'note')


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


CARDIO_FIELDS = ('duration_sec', 'distance', 'distance_unit')


def is_cardio(exercise):
    """Exercise Kind: cardio category -> Cardio, anything else -> Strength."""
    return exercise is not None and exercise.category == 'cardio'


class OwnWorkoutField(serializers.PrimaryKeyRelatedField):
    """One of the requesting user's workouts; another user's answers like one that doesn't exist."""

    def get_queryset(self):
        return Workout.objects.filter(user=self.context['request'].user)


class PerformedExerciseSerializer(serializers.ModelSerializer):
    """
    Serializer for PerformedExercise objects, including nested exercise details.
    Superset grouping is only written with the whole workout (see WorkoutSerializer),
    where it can be validated across members.
    The valid shape depends on the exercise's Kind (ADR 0001): strength = sets + reps
    (+ weights) + weight_unit (lb|kg, ADR 0002), cardio = duration_sec (+ distance with distance_unit), sets 0, empty arrays.
    """
    workout = OwnWorkoutField()
    exercise = ExerciseSummarySerializer(read_only=True)
    exercise_id = serializers.PrimaryKeyRelatedField(
        queryset=Exercise.objects.all(), source='exercise', write_only=True
    )
    sets = serializers.IntegerField(min_value=0, required=False)
    reps_per_set = serializers.JSONField(required=False)
    duration_sec = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    distance = serializers.DecimalField(
        max_digits=7, decimal_places=2, min_value=Decimal('0.01'),
        allow_null=True, required=False, coerce_to_string=False,
    )
    distance_unit = serializers.ChoiceField(
        choices=PerformedExercise.DISTANCE_UNITS, allow_null=True, required=False
    )
    weight_unit = serializers.ChoiceField(choices=WEIGHT_UNITS, allow_null=True, required=False)
    # Body Weight Used (ADR 0003): snapshotted by the server on create; a client value is ignored
    body_weight_used = serializers.DecimalField(max_digits=5, decimal_places=1, read_only=True, coerce_to_string=False)

    class Meta:
        model = PerformedExercise
        fields = '__all__'
        read_only_fields = ('superset_group', 'body_weight_used', 'body_weight_used_unit')

    def get_fields(self):
        return _limit_exercises_to_user(self, super().get_fields())

    def validate(self, attrs):
        attrs = super().validate(attrs)
        instance = self.instance
        def current(field, default=None):
            if field in attrs:
                return attrs[field]
            return getattr(instance, field) if instance is not None else default

        exercise = current('exercise')
        # a row logged with sets before cardio entries existed stays editable as-is
        legacy_strength_row = (
            instance is not None and instance.duration_sec is None and 'exercise' not in attrs
            and not any(field in attrs for field in CARDIO_FIELDS)
        )
        if is_cardio(exercise) and not legacy_strength_row:
            return self._validate_cardio(attrs, current)
        # (only a legacy set-based *cardio* row may stay without a weight_unit)
        return self._validate_strength(attrs, current, legacy=legacy_strength_row and is_cardio(exercise))

    def _validate_cardio(self, attrs, current):
        errors = {}
        if current('duration_sec') is None:
            errors['duration_sec'] = 'A cardio entry needs a duration.'
        if current('reps_per_set'):
            errors['reps_per_set'] = 'A cardio entry has no reps.'
        if current('weights_per_set'):
            errors['weights_per_set'] = 'A cardio entry has no weights.'
        if current('sets'):
            errors['sets'] = 'A cardio entry has no sets.'
        if (current('distance') is None) != (current('distance_unit') is None):
            errors['distance'] = 'Distance and distance unit go together.'
        if current('superset_group') is not None:
            errors['superset_group'] = 'A cardio exercise cannot be in a superset.'
        if current('weight_unit') is not None:
            errors['weight_unit'] = 'A cardio entry has no weights.'
        if errors:
            raise serializers.ValidationError(errors)
        attrs.update(sets=0, reps_per_set=[], weights_per_set=[])
        return attrs

    def _validate_strength(self, attrs, current, legacy=False):
        errors = {
            field: 'Only cardio exercises take this field.'
            for field in CARDIO_FIELDS if current(field) is not None
        }
        # a legacy set-based cardio row predates weight units: it may stay without one
        required = ('sets', 'reps_per_set') if legacy else ('sets', 'reps_per_set', 'weight_unit')
        for field in required:
            if current(field) is None:
                errors[field] = 'This field is required.'
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class WorkoutPerformedExerciseSerializer(PerformedExerciseSerializer):
    """A performed exercise nested in a workout payload (its workout is implied)."""
    workout = serializers.PrimaryKeyRelatedField(read_only=True)
    superset_group = serializers.IntegerField(min_value=1, allow_null=True, required=False)

    class Meta(PerformedExerciseSerializer.Meta):
        read_only_fields = ('workout', 'body_weight_used', 'body_weight_used_unit')


class WorkoutSerializer(serializers.ModelSerializer):
    """
    Serializer for Workout objects, including nested performed exercises.
    On create, `performed_exercises` (optional) is saved with the workout in one transaction.
    The create response also has `reached_goals`: the Strength Goals this workout reached.
    `workout_day` is the user's local date (ADR 0005); without it, the timestamp's date in New York.
    """
    performed_exercises = WorkoutPerformedExerciseSerializer(many=True, required=False)
    version = serializers.SerializerMethodField()  # what replacing the contents must be based on

    class Meta:
        model = Workout
        exclude = ('saved_at',)
        read_only_fields = ('user',)
        extra_kwargs = {'workout_day': {'required': False}}

    def get_version(self, obj):
        return workout_version(obj)

    def validate_workout_day(self, value):
        # Fixed once saved: weeks and Streaks depend on it
        if self.instance is not None and value != self.instance.workout_day:
            raise serializers.ValidationError("A workout's day can't be changed.")
        return value

    def validate(self, attrs):
        # Local dates are at most a day from the UTC one; a wrong day could never be corrected
        if self.instance is None and 'workout_day' in attrs:
            if not self._same_day_somewhere(attrs['workout_day'], attrs.get('date', timezone.now())):
                raise serializers.ValidationError({'workout_day': "This day doesn't match the workout's date."})
        if self.instance is not None and 'date' in attrs:
            if not self._same_day_somewhere(self.instance.workout_day, attrs['date']):
                raise serializers.ValidationError({'date': "This date doesn't match the workout's day."})
        return attrs

    @staticmethod
    def _same_day_somewhere(day, when):
        return abs(day - when.astimezone(dt_timezone.utc).date()) <= timedelta(days=1)

    def validate_performed_exercises(self, value):
        return validate_superset_groups(value)

    @transaction.atomic
    def create(self, validated_data):
        items = validated_data.pop('performed_exercises', None)
        validated_data['user'] = self.context['request'].user
        validated_data.setdefault('date', timezone.now())
        validated_data.setdefault('workout_day', fallback_workout_day(validated_data['date']))
        if items:
            snapshot = body_weight_snapshot(validated_data['user'], validated_data['workout_day'])
            for item in items:
                item.update(snapshot_fields(item['exercise'], snapshot))
        if items is not None:
            # stored in lb, each row converted from the unit it was entered in (ADR 0002)
            validated_data['total_volume'] = workout_volume_lb(PerformedExercise(**item) for item in items)
        items = items or []
        workout = super().create(validated_data)
        PerformedExercise.objects.bulk_create([
            PerformedExercise(workout=workout, **item) for item in items
        ])
        workout.reached_goals = [
            goal for goal in StrengthGoalService.sync_reached(workout.user, {item['exercise'].id for item in items})
            if goal.reached_workout_id == workout.id
        ]
        return workout

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if hasattr(instance, 'reached_goals'):  # just created or replaced
            data['reached_goals'] = ReachedGoalSerializer(instance.reached_goals, many=True).data
        return data

    def update(self, instance, validated_data):
        if 'performed_exercises' in validated_data:
            raise serializers.ValidationError(
                {'performed_exercises': 'Exercises can only be set when creating a workout.'}
            )
        return super().update(instance, validated_data)


class WorkoutContentsRowSerializer(WorkoutPerformedExerciseSerializer):
    """A row of a saved workout's new contents: as when creating, plus the `id` of the row it replaces."""
    id = serializers.IntegerField(required=False)

    def _saved_row(self, pk):
        rows = self.root.instance.performed_exercises.all()  # prefetched
        return next((pe for pe in rows if pe.id == pk), None)

    def validate_id(self, value):
        if self._saved_row(value) is None:
            raise serializers.ValidationError("This exercise isn't in the workout.")
        return value

    def validate(self, attrs):
        # a cardio row logged with sets, before cardio entries existed, stays valid as it is
        row = self._saved_row(attrs.get('id'))
        if (row and is_cardio(row.exercise) and row.duration_sec is None and attrs['exercise'] == row.exercise
                and attrs.get('duration_sec') is None):
            return self._validate_strength(attrs, attrs.get, legacy=True)
        return super().validate(attrs)


class WorkoutContentsSerializer(serializers.ModelSerializer):
    """
    A saved workout's new name and exercises, all of them, made on `version`. Pass the locked workout as instance.
    WorkoutChanged when it has another version by now: checked first, as its rows may be gone too.
    """
    version = serializers.CharField()
    performed_exercises = WorkoutContentsRowSerializer(many=True, allow_empty=False)

    class Meta:
        model = Workout
        fields = ('version', 'name', 'performed_exercises')
        extra_kwargs = {'name': {'required': True}}

    def validate_version(self, value):
        if value != workout_version(self.instance):
            raise WorkoutChanged()
        return value

    def validate_performed_exercises(self, value):
        ids = [item['id'] for item in value if 'id' in item]
        if len(set(ids)) != len(ids):
            raise serializers.ValidationError('The same row is sent twice.')
        return validate_superset_groups(value)

    def update(self, instance, validated_data):
        return WorkoutService.replace_contents(
            instance, validated_data['name'], validated_data['performed_exercises'])


class WorkoutSummarySerializer(serializers.ModelSerializer):
    """
    Lightweight serializer for list views when summary=1 is requested (the Home cards).
    Excludes performed_exercises for faster payloads; counts are annotated and PRs batched by the view; `cardio_duration_sec` is the workout's total
    cardio duration (0 without cardio), annotated by the view, for the Home card and Cardio chip.
    """
    cardio_duration_sec = serializers.SerializerMethodField()
    exercise_count = serializers.IntegerField(read_only=True)
    total_sets = serializers.IntegerField(read_only=True)
    muscle_groups = serializers.SerializerMethodField()
    pr_count = serializers.SerializerMethodField()

    class Meta:
        model = Workout
        fields = ('id', 'date', 'workout_day', 'name', 'total_volume', 'cardio_duration_sec',
                  'exercise_count', 'total_sets', 'muscle_groups', 'pr_count')
        read_only_fields = fields

    def get_muscle_groups(self, obj):
        """The muscle groups trained, as Muscle balance counts them: {main, secondary} (the card's body map)."""
        return trained_groups(obj.performed_exercises.all())

    def get_pr_count(self, obj):
        """Personal Records set in this workout, from `context['records']` (feed_service.workout_records, batched)."""
        return len(self.context['records'][obj.id]['prs'])

    def get_cardio_duration_sec(self, obj):
        total = getattr(obj, 'cardio_total_sec', None)
        if total is None and not hasattr(obj, 'cardio_total_sec'):
            total = sum(pe.duration_sec or 0 for pe in obj.performed_exercises.all())
        return total or 0

class UserRegistrationSerializer(serializers.ModelSerializer):
    """
    Serializer for registering a new user.
    """
    password = serializers.CharField(write_only=True, min_length=8)
    # Required, but checked in validate(): only a page from before it was asked leaves it out
    gender = serializers.ChoiceField(choices=GENDERS, write_only=True, required=False)

    class Meta:
        model = User
        fields = ['id', 'username', 'password', 'gender']

    def validate(self, attrs):
        if 'gender' not in attrs:
            raise serializers.ValidationError({
                'gender': ['Choose female or male.'],
                # That older page shows only username and password messages
                'username': ['Sign-up has changed. Reload the page and try again.'],
            })
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        user = User(username=validated_data['username'])
        user.set_password(validated_data['password'])
        user.save()
        UserProfile.objects.create(user=user, gender=validated_data['gender'])
        return user


class TemplateExerciseSerializer(serializers.ModelSerializer):
    """
    One exercise slot in a workout template. Read: nested exercise + order.
    Write: exercise_id + target_sets (order comes from list position).
    target_sets: at least 1 for strength, null for cardio (no target); cardio can't be in a superset.
    """
    exercise = ExerciseSummarySerializer(read_only=True)
    exercise_id = serializers.PrimaryKeyRelatedField(
        queryset=Exercise.objects.all(), source='exercise', write_only=True
    )
    target_sets = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    superset_group = serializers.IntegerField(min_value=1, allow_null=True, required=False)

    class Meta:
        model = TemplateExercise
        fields = ('id', 'exercise', 'exercise_id', 'order', 'target_sets', 'superset_group')
        read_only_fields = ('id', 'order')

    def get_fields(self):
        return _limit_exercises_to_user(self, super().get_fields())

    def validate(self, attrs):
        exercise = attrs.get('exercise')
        target_sets = attrs.get('target_sets')
        if is_cardio(exercise):
            if target_sets is not None:
                raise serializers.ValidationError({'target_sets': 'Cardio exercises have no target sets.'})
            if attrs.get('superset_group') is not None:
                raise serializers.ValidationError({'superset_group': "Cardio exercises can't be in a superset."})
        elif target_sets is None:
            raise serializers.ValidationError({'target_sets': 'Target sets is required for strength exercises.'})
        return attrs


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
    """One past session of an exercise, with its workout's date and Workout Day."""
    workout_id = serializers.IntegerField(read_only=True)
    date = serializers.DateTimeField(source='workout.date', read_only=True)
    workout_day = serializers.DateField(source='workout.workout_day', read_only=True)
    # a number, as on performed exercises
    distance = serializers.DecimalField(max_digits=7, decimal_places=2, read_only=True, coerce_to_string=False)
    body_weight_used = serializers.DecimalField(max_digits=5, decimal_places=1, read_only=True, coerce_to_string=False)

    class Meta:
        model = PerformedExercise
        fields = [
            'id', 'workout_id', 'date', 'workout_day', 'sets', 'reps_per_set', 'weights_per_set',
            'duration_sec', 'distance', 'distance_unit', 'weight_unit',
            'body_weight_used', 'body_weight_used_unit',
        ]


class UserProfileSerializer(serializers.ModelSerializer):
    """The current user's preferences."""
    class Meta:
        model = UserProfile
        fields = ('weight_unit', 'gender')
        extra_kwargs = {'gender': {'allow_null': False, 'allow_blank': False}}  # can be changed, not cleared


class BodyWeightEntrySerializer(serializers.ModelSerializer):
    """A Body Weight Entry, in the unit it was entered in (ADR 0002)."""
    weight = serializers.DecimalField(
        max_digits=5, decimal_places=1, min_value=Decimal('0.1'), coerce_to_string=False,
    )

    class Meta:
        model = BodyWeightEntry
        fields = ('id', 'date', 'weight', 'weight_unit')
        # (user, date) uniqueness is a create-or-replace, handled by the view, not a validation error
        validators = []

    def validate_date(self, value):
        # One day of slack: the user's local "today" can be ahead of the server's
        if value > timezone.localdate() + timedelta(days=1):
            raise serializers.ValidationError("Date can't be in the future.")
        return value


class GoalExerciseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Exercise
        fields = ['id', 'name', 'muscle_group', 'category', 'body_weight_share']
        read_only_fields = fields


class StrengthGoalSerializer(serializers.ModelSerializer):
    """
    A Strength Goal as entered. `today` (the user's local date, required on every write) decides whether a
    deadline is past and which Body Weight Entry counts. The exercise is fixed once the goal is set.
    """
    exercise = GoalExerciseSerializer(read_only=True)
    exercise_id = serializers.PrimaryKeyRelatedField(
        queryset=Exercise.objects.all(), source='exercise', write_only=True
    )
    weight = serializers.DecimalField(
        max_digits=6, decimal_places=2, min_value=Decimal('0'), coerce_to_string=False)
    today = serializers.DateField(write_only=True)

    class Meta:
        model = StrengthGoal
        fields = ('id', 'exercise', 'exercise_id', 'weight', 'weight_unit', 'reps', 'deadline', 'created_at', 'today')

    def get_fields(self):
        return _limit_exercises_to_user(self, super().get_fields())

    def validate_exercise_id(self, value):
        if is_cardio(value):
            raise serializers.ValidationError('Strength goals are for strength exercises.')
        return value

    def validate(self, attrs):
        if 'today' not in attrs:
            raise serializers.ValidationError({'today': 'This field is required.'})
        if self.instance is not None:
            attrs.pop('exercise', None)
        exercise = attrs.get('exercise') or self.instance.exercise
        if attrs.get('weight') == 0 and exercise.body_weight_share is None:
            raise serializers.ValidationError({'weight': 'Enter a weight above 0.'})
        deadline = attrs.get('deadline')
        # A deadline that passed since may stay as it is
        if deadline and deadline < attrs['today'] and deadline != getattr(self.instance, 'deadline', None):
            raise serializers.ValidationError({'deadline': "The deadline can't be in the past."})
        return attrs


class ReachedGoalSerializer(serializers.ModelSerializer):
    """A reached Strength Goal: the target as entered, the day and the workout that reached it."""
    exercise = GoalExerciseSerializer(read_only=True)
    weight = serializers.DecimalField(max_digits=6, decimal_places=2, coerce_to_string=False)
    workout_id = serializers.IntegerField(source='reached_workout_id')

    class Meta:
        model = StrengthGoal
        fields = ('id', 'exercise', 'weight', 'weight_unit', 'reps', 'reached_on', 'workout_id')
        read_only_fields = fields


class StrengthGoalBestQuerySerializer(StrengthGoalSerializer):
    """The query of `strength-goals/best/`: which exercise, and the user's local date."""
    class Meta:
        model = StrengthGoal
        fields = ('exercise_id', 'today')


class HabitGoalSerializer(serializers.Serializer):
    """Input of a Habit Goal change."""
    days_per_week = serializers.IntegerField(min_value=1, max_value=7)


class SetGoalSerializer(serializers.Serializer):
    """Input of a Set Goal change."""
    level = serializers.ChoiceField(choices=SetGoal.Level.choices)
    today = serializers.DateField()


class BreakLengthSerializer(serializers.Serializer):
    """Input of a change to a Break."""
    weeks = serializers.IntegerField(min_value=1, max_value=4, error_messages=dict.fromkeys(
        ('required', 'null', 'invalid', 'min_value', 'max_value'), 'A Break can be 1 to 4 weeks long.'))


class BreakSerializer(BreakLengthSerializer):
    """Input of a new Break."""
    starts_on = serializers.DateField(error_messages=dict.fromkeys(
        ('required', 'null', 'invalid', 'datetime'), 'Choose the Monday your Break starts.'))


class PublicUserSerializer(serializers.ModelSerializer):
    """
    The only shape another user appears in on social payloads (ADR 0004): `{id, username}`.
    Future public profile fields (display name, avatar) get added here and nowhere else.
    """
    class Meta:
        model = User
        fields = ['id', 'username']
        read_only_fields = fields


class CrewNameSerializer(serializers.Serializer):
    name = serializers.CharField()

    def validate_name(self, value):
        name = ' '.join(value.split())
        if not any(char.isprintable() and not char.isspace() for char in name):
            raise serializers.ValidationError('Give your crew a name.')
        if len(name) > 30:
            raise serializers.ValidationError('Use 30 characters or fewer.')
        return name


class IsFriendMixin(serializers.Serializer):
    """
    For rows with a `user`. `is_friend`: that user is the viewer's own friend, so their page opens (False for the viewer).
    Needs `context['friend_ids']` (FriendshipService.friend_ids), one query for the whole list.
    """
    is_friend = serializers.SerializerMethodField()

    def get_is_friend(self, obj) -> bool:
        return obj.user_id in self.context['friend_ids']


class CrewMemberWeekSerializer(serializers.Serializer):
    """
    All a Crew member sees of another (ADR 0007): username and trained days. Never add to it without a new decision.
    `is_friend` only says whether they are the viewer's own friend.
    """
    user = PublicUserSerializer()
    trained_days = serializers.ListField(child=serializers.DateField())
    is_friend = serializers.BooleanField()


class FriendPageWeekSerializer(serializers.Serializer):
    starts_on = serializers.DateField()
    trained_days = serializers.ListField(child=serializers.DateField())


class LiftExerciseSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()


class LiftSetSerializer(serializers.Serializer):
    """A best logged set, as entered. `added`: the weight is added weight (0 = none); no weight: most reps."""
    weight = serializers.FloatField(allow_null=True)
    reps = serializers.IntegerField()
    weight_unit = serializers.CharField(allow_null=True)
    added = serializers.BooleanField()


class SharedLiftSerializer(serializers.Serializer):
    exercise = LiftExerciseSerializer()
    yours = LiftSetSerializer()
    theirs = LiftSetSerializer()


class SharedLiftsSerializer(serializers.Serializer):
    items = SharedLiftSerializer(many=True)
    more = serializers.BooleanField()


class FriendPageSerializer(serializers.Serializer):
    """A friend's page. Never body weight, goals, Streak, Breaks or gender."""
    user = PublicUserSerializer()
    weeks = FriendPageWeekSerializer(many=True)
    lifts = SharedLiftsSerializer()


class CrewSharedWeekSerializer(serializers.Serializer):
    """The Crew Week's shared numbers, and whether the viewer counts in them. Nobody is named."""
    trained_days = serializers.IntegerField()
    target = serializers.IntegerField(allow_null=True)
    streak = serializers.IntegerField()
    counts_you = serializers.BooleanField()


class ProposeChallengeSerializer(serializers.Serializer):
    AMOUNTS = {CrewChallenge.DAYS: (1, 7), CrewChallenge.SETS: (10, 1000)}

    kind = serializers.ChoiceField(choices=CrewChallenge.KINDS)
    amount = serializers.IntegerField()
    muscle_group = serializers.ChoiceField(choices=Exercise.MUSCLE_GROUPS, required=False, allow_null=True)

    def validate(self, data):
        least, most = self.AMOUNTS[data['kind']]
        if not least <= data['amount'] <= most:
            raise serializers.ValidationError({'amount': f'Choose {least} to {most}.'})
        if data['kind'] == CrewChallenge.SETS and not data.get('muscle_group'):
            raise serializers.ValidationError({'muscle_group': 'Choose a muscle group.'})
        if data['kind'] == CrewChallenge.DAYS and data.get('muscle_group'):
            raise serializers.ValidationError({'muscle_group': 'Only for a number of sets.'})
        return data


class ChallengeProgressSerializer(serializers.Serializer):
    done = serializers.IntegerField()
    of = serializers.IntegerField()


class CrewChallengeSerializer(serializers.Serializer):
    """
    A Crew Challenge as the viewer may see it: numbers only, nobody named. `progress` and `your_days` are null for
    whoever isn't in it. Never add who is in it, who proposed it or who hasn't done their part.
    """
    id = serializers.IntegerField()
    kind = serializers.CharField()
    amount = serializers.IntegerField()
    muscle_group = serializers.CharField(allow_null=True)
    starts_on = serializers.DateField()
    members = serializers.IntegerField()
    is_in = serializers.BooleanField()
    hidden = serializers.BooleanField()
    can_join = serializers.BooleanField()
    can_leave = serializers.BooleanField()
    can_take_back = serializers.BooleanField()
    progress = ChallengeProgressSerializer(allow_null=True)
    your_days = serializers.IntegerField(allow_null=True)


class CrewSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    max_members = serializers.IntegerField()
    week_starts_on = serializers.DateField()
    week = CrewSharedWeekSerializer()
    members = CrewMemberWeekSerializer(many=True)
    invited = PublicUserSerializer(many=True)
    challenge = CrewChallengeSerializer(allow_null=True)
    can_propose_for = serializers.DateField(allow_null=True)


class IncomingFriendRequestSerializer(serializers.ModelSerializer):
    # `from` is a keyword, so the field is renamed in to_representation
    from_user = PublicUserSerializer(read_only=True)

    class Meta:
        model = FriendRequest
        fields = ['id', 'from_user', 'created_at']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['from'] = data.pop('from_user')
        return data


class OutgoingFriendRequestSerializer(serializers.ModelSerializer):
    to = PublicUserSerializer(source='to_user', read_only=True)

    class Meta:
        model = FriendRequest
        fields = ['id', 'to', 'created_at']


class LatestCommentSerializer(serializers.ModelSerializer):
    """A comment as the Feed shows it."""
    user = PublicUserSerializer(read_only=True)

    class Meta:
        model = WorkoutComment
        fields = ['user', 'text', 'created_at']
        read_only_fields = fields


class CommentSerializer(IsFriendMixin, LatestCommentSerializer):
    """A comment on the workout page. `can_delete`: the viewer wrote it or owns the workout."""
    can_delete = serializers.SerializerMethodField()
    parent_id = serializers.IntegerField(read_only=True)
    reply_to = serializers.SerializerMethodField()
    like_count = serializers.IntegerField(read_only=True)
    liked_by_me = serializers.BooleanField(read_only=True)

    class Meta(LatestCommentSerializer.Meta):
        fields = ['id', 'user', 'text', 'created_at', 'can_delete', 'is_friend', 'parent_id', 'reply_to', 'like_count',
                  'liked_by_me']
        read_only_fields = fields

    def get_reply_to(self, obj):
        """Whom a reply answers; null once that person isn't shown on this workout any more."""
        return PublicUserSerializer(obj.reply_to_user).data if obj.names_reply_to else None

    def get_can_delete(self, obj):
        return self.context['request'].user.pk in (obj.user_id, obj.workout.user_id)


class CommentInputSerializer(serializers.Serializer):
    text = serializers.CharField(allow_blank=True, trim_whitespace=False)
    client_id = serializers.UUIDField()
    reply_to = serializers.IntegerField(required=False, allow_null=True, min_value=1)

    def validate_text(self, value):
        text = clean_comment_text(value)
        if not text:
            raise serializers.ValidationError('Write something first.')
        if len(text) > WorkoutComment.MAX_LENGTH:
            raise serializers.ValidationError(f'A comment can have up to {WorkoutComment.MAX_LENGTH} characters.')
        return text


class ReactionSerializer(IsFriendMixin, serializers.ModelSerializer):
    """Who reacted to a workout, and how. As input only `kind`; without one it is Kudos."""
    user = PublicUserSerializer(read_only=True)
    kind = serializers.ChoiceField(choices=Kudos.Kind.choices, default=Kudos.Kind.KUDOS)

    class Meta:
        model = Kudos
        fields = ['user', 'kind', 'is_friend']


class FeedItemSerializer(serializers.ModelSerializer):
    """
    A Feed Item (social, ADR 0004): a workout summary with its owner as the public user shape.
    Never carries body weight fields. `total_volume` (lb) is the one the viewer may see (ADR 0008); counts are annotated by FeedService.
    """
    workout_id = serializers.IntegerField(source='id', read_only=True)
    user = PublicUserSerializer(read_only=True)
    saved_at = serializers.SerializerMethodField()
    exercise_count = serializers.IntegerField(read_only=True)
    total_sets = serializers.IntegerField(read_only=True)
    cardio_duration_sec = serializers.IntegerField(source='cardio_total_sec', read_only=True)
    total_volume = serializers.SerializerMethodField()
    prs = serializers.SerializerMethodField()
    headline = serializers.SerializerMethodField()
    muscles = serializers.SerializerMethodField()
    kudos_count = serializers.IntegerField(read_only=True)
    kudoed_by_me = serializers.BooleanField(read_only=True)
    reactions = serializers.DictField(read_only=True)
    my_reaction = serializers.CharField(read_only=True)
    reacted_by = ReactionSerializer(many=True, read_only=True)
    comment_count = serializers.IntegerField(read_only=True)
    latest_comment = LatestCommentSerializer(read_only=True)
    is_own = serializers.SerializerMethodField()

    class Meta:
        model = Workout
        fields = ['workout_id', 'user', 'date', 'workout_day', 'saved_at', 'name', 'exercise_count', 'total_sets',
                  'total_volume', 'cardio_duration_sec', 'prs', 'headline', 'muscles', 'kudos_count', 'kudoed_by_me',
                  'reactions', 'my_reaction', 'reacted_by', 'comment_count', 'latest_comment', 'is_own']
        read_only_fields = fields

    def get_total_volume(self, obj):
        return visible_volume_lb(self.context['request'].user, obj)

    def get_saved_at(self, obj):
        """To the minute, and only while the workout is fresh (see shown_saved_at)."""
        saved_at = shown_saved_at(obj, timezone.now())
        return saved_at and serializers.DateTimeField().to_representation(saved_at)

    def get_prs(self, obj):
        """PR badges from `context['records']` (feed_service.workout_records, batched per page)."""
        return self.context['records'][obj.id]['prs']

    def get_headline(self, obj):
        return self.context['records'][obj.id]['headline']

    def get_muscles(self, obj):
        """The muscle groups trained, as Muscle balance counts them: {main, secondary}."""
        return trained_groups(obj.performed_exercises.all())

    def get_is_own(self, obj):
        return obj.user_id == self.context['request'].user.pk


class SocialExerciseSerializer(serializers.ModelSerializer):
    """The exercise fields a friend needs to read a set (name, Kind, Body Weight Share)."""

    class Meta:
        model = Exercise
        fields = ['id', 'name', 'muscle_group', 'category', 'body_weight_share']
        read_only_fields = fields


class SocialPerformedExerciseSerializer(serializers.ModelSerializer):
    """
    A performed exercise in a friend's read-only workout (ADR 0004). Body Weight Used is never
    included (ADR 0003 privacy): `uses_body_weight` only says the row's sets read "10 × BW (+ added)".
    """
    exercise = SocialExerciseSerializer(read_only=True)
    distance = serializers.DecimalField(max_digits=7, decimal_places=2, read_only=True, coerce_to_string=False)
    uses_body_weight = serializers.SerializerMethodField()

    class Meta:
        model = PerformedExercise
        fields = ['id', 'exercise', 'sets', 'reps_per_set', 'weights_per_set', 'weight_unit', 'superset_group',
                  'duration_sec', 'distance', 'distance_unit', 'uses_body_weight']
        read_only_fields = fields

    def get_uses_body_weight(self, obj):
        return obj.exercise.body_weight_share is not None  # the exercise, not the snapshot: no weigh-in still reads "10 × BW"


class SocialWorkoutSerializer(serializers.ModelSerializer):
    """
    A friend's (or own) whole workout, read-only. No body weight fields; `total_volume` (lb) is the one the viewer may see (ADR 0008).
    Kudos fields come from FeedService.attach_kudos_givers.
    """
    workout_id = serializers.IntegerField(source='id', read_only=True)
    user = PublicUserSerializer(read_only=True)
    performed_exercises = SocialPerformedExerciseSerializer(many=True, read_only=True)
    is_own = serializers.SerializerMethodField()
    total_volume = serializers.SerializerMethodField()
    prs = serializers.SerializerMethodField()
    muscles = serializers.SerializerMethodField()
    kudos_count = serializers.IntegerField(read_only=True)
    kudoed_by_me = serializers.BooleanField(read_only=True)
    reactions = serializers.DictField(read_only=True)
    my_reaction = serializers.CharField(read_only=True)
    kudos = PublicUserSerializer(source='kudos_givers', many=True, read_only=True)
    reacted_by = ReactionSerializer(many=True, read_only=True)

    class Meta:
        model = Workout
        fields = ['workout_id', 'user', 'date', 'workout_day', 'name', 'total_volume', 'is_own', 'performed_exercises', 'prs', 'muscles',
                  'kudos_count', 'kudoed_by_me', 'kudos', 'reactions', 'my_reaction', 'reacted_by']
        read_only_fields = fields

    def get_total_volume(self, obj):
        return visible_volume_lb(self.context['request'].user, obj)

    def get_prs(self, obj):
        """PR badges from `context['records']` (feed_service.workout_records)."""
        return self.context['records'][obj.id]['prs']

    def get_muscles(self, obj):
        """The muscle groups trained, as Muscle balance counts them: {main, secondary}."""
        return trained_groups(obj.performed_exercises.all())

    def get_is_own(self, obj):
        return obj.user_id == self.context['request'].user.pk


class NextStepDismissSerializer(serializers.Serializer):
    """Input of "Not now" on a Next Step."""
    topic = serializers.CharField(max_length=32)
    today = serializers.DateField()


class NotificationSettingsSerializer(serializers.Serializer):
    """The switches to change; one left out stays as it is (no `default`, so that a missing one isn't False)."""
    comments = serializers.BooleanField(required=False)
    requests = serializers.BooleanField(required=False)
    reactions = serializers.BooleanField(required=False)


class PushKeysSerializer(serializers.Serializer):
    p256dh = serializers.CharField(max_length=100)
    auth = serializers.CharField(max_length=30)

    def validate_p256dh(self, value):
        if not is_public_key(value):
            raise serializers.ValidationError('Not a public key.')
        return value

    def validate_auth(self, value):
        try:
            decode_key(value, 16)
        except ValueError:
            raise serializers.ValidationError('Not a secret of 16 bytes.')
        return value


class PushSubscriptionSerializer(serializers.Serializer):
    """What the browser's PushSubscription.toJSON() gives, and the device's time zone."""
    endpoint = serializers.CharField(max_length=1000, trim_whitespace=False)
    keys = PushKeysSerializer()
    time_zone = serializers.CharField(max_length=64)

    def validate_endpoint(self, value):
        if not is_push_service(value):
            raise serializers.ValidationError('Not a known push service.')
        return value

    def validate_time_zone(self, value):
        if value not in available_timezones():
            raise serializers.ValidationError('Not a time zone.')
        return value


class PushEndpointSerializer(serializers.Serializer):
    endpoint = serializers.CharField(trim_whitespace=False)


class SocialSeenSerializer(serializers.Serializer):
    up_to = serializers.DateTimeField(required=False)  # `as_of` of the Activity that was shown

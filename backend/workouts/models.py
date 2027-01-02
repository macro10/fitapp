from datetime import timedelta

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.functions import Now
from django.db.models.signals import post_delete, pre_delete
from django.dispatch import receiver
from django.contrib.auth.models import User
from django.utils import timezone
from zoneinfo import ZoneInfo

def validate_share_step(value):
    if value is not None and value % 10:
        raise ValidationError('Body weight share must be a multiple of 10.')


class Exercise(models.Model):
    # Existing choices
    MUSCLE_GROUPS = [
        ('chest', 'Chest'),
        ('back', 'Back'),
        ('shoulders', 'Shoulders'),
        ('arms', 'Arms'),
        ('legs', 'Legs'),
        ('core', 'Core'),
    ]

    # New choices from free-exercise-db
    FORCE_TYPES = [
        ('static', 'Static'),
        ('pull', 'Pull'),
        ('push', 'Push'),
    ]

    LEVEL_CHOICES = [
        ('beginner', 'Beginner'),
        ('intermediate', 'Intermediate'),
        ('expert', 'Expert'),
    ]

    MECHANIC_TYPES = [
        ('isolation', 'Isolation'),
        ('compound', 'Compound'),
    ]

    EQUIPMENT_TYPES = [
        ('medicine ball', 'Medicine Ball'),
        ('dumbbell', 'Dumbbell'),
        ('body only', 'Body Only'),
        ('bands', 'Bands'),
        ('kettlebells', 'Kettlebells'),
        ('foam roll', 'Foam Roll'),
        ('cable', 'Cable'),
        ('machine', 'Machine'),
        ('barbell', 'Barbell'),
        ('exercise ball', 'Exercise Ball'),
        ('e-z curl bar', 'EZ Curl Bar'),
        ('other', 'Other'),
    ]

    CATEGORY_CHOICES = [
        ('powerlifting', 'Powerlifting'),
        ('strength', 'Strength'),
        ('stretching', 'Stretching'),
        ('cardio', 'Cardio'),
        ('olympic weightlifting', 'Olympic Weightlifting'),
        ('strongman', 'Strongman'),
        ('plyometrics', 'Plyometrics'),
    ]

    # Keep the auto-incrementing ID
    # id = models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')

    # Required fields (maintaining existing ones)
    name = models.CharField(max_length=100)
    muscle_group = models.CharField(max_length=20, choices=MUSCLE_GROUPS, default='core')
    is_custom = models.BooleanField(default=False)
    owner = models.ForeignKey(User, null=True, blank=True, on_delete=models.CASCADE, related_name='custom_exercises')

    # New fields from free-exercise-db
    force = models.CharField(max_length=10, choices=FORCE_TYPES, null=True, blank=True)
    level = models.CharField(max_length=20, choices=LEVEL_CHOICES, default='beginner')
    mechanic = models.CharField(max_length=20, choices=MECHANIC_TYPES, null=True, blank=True)
    equipment = models.CharField(max_length=20, choices=EQUIPMENT_TYPES, null=True, blank=True)
    primaryMuscles = models.JSONField(default=list)  # Using JSONField for arrays
    secondaryMuscles = models.JSONField(default=list)
    instructions = models.JSONField(default=list)
    category = models.CharField(max_length=30, choices=CATEGORY_CHOICES, default='strength')
    images = models.JSONField(default=list)
    # The owner's own words on a custom exercise (plain text); never part of a social answer
    note = models.CharField(max_length=500, blank=True, default='', db_default='')
    # Body Weight Share (% of body weight moved, 10..100 in steps of 10); null = not a Bodyweight Exercise
    body_weight_share = models.PositiveSmallIntegerField(
        null=True, blank=True,
        validators=[MinValueValidator(10), MaxValueValidator(100), validate_share_step],
    )

    def __str__(self):
        return self.name

    @property
    def has_how_to(self):
        """Whether there is a How to: the note of a custom exercise, or what the catalog knows."""
        if self.is_custom:
            return bool(self.note)
        return bool(self.instructions or self.images or self.primaryMuscles or self.secondaryMuscles or self.equipment)

    def clean(self):
        super().clean()
        if self.body_weight_share is not None and self.category == 'cardio':
            raise ValidationError({'body_weight_share': 'A cardio exercise cannot be a bodyweight exercise.'})

    class Meta:
        db_table = 'exercise'  # Optional: explicitly set table name

WEIGHT_UNITS = [('lb', 'Pounds'), ('kg', 'Kilograms')]
KG_PER_LB = 0.45359237


def to_lb(weight, unit):
  """A weight in `unit` (lb|kg; missing = lb) converted to lb."""
  return weight / KG_PER_LB if unit == 'kg' else weight


def convert_weight(weight, from_unit, to_unit):
  """A weight in `from_unit` converted to `to_unit` (lb|kg; missing = lb)."""
  lb = to_lb(weight, from_unit)
  return lb * KG_PER_LB if to_unit == 'kg' else lb


GENDERS = [('female', 'Female'), ('male', 'Male')]


class UserProfile(models.Model):
  """Per-user preferences, created lazily on first read."""
  user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
  weight_unit = models.CharField(max_length=2, choices=WEIGHT_UNITS, default='lb')
  # Picks the user's body figure, private to them; null = signed up before it was asked
  gender = models.CharField(max_length=6, choices=GENDERS, null=True, blank=True)
  # Invite Link secret (URL-safe): generated on first request, replaced on reset (old link dies at once)
  invite_token = models.CharField(max_length=64, unique=True, null=True, blank=True)
  # Friends tab badge: Kudos received after this count as new; null = never opened (all count)
  social_seen_at = models.DateTimeField(null=True, blank=True)
  # "Not now" on the Friends page's card to start a Crew
  crew_start_dismissed = models.BooleanField(default=False, db_default=False)
  # Monday of the last week whose recap card was put away on Home; null = none yet
  recap_dismissed_week = models.DateField(null=True, blank=True)

  def __str__(self):
    return f"{self.user.username}'s profile"


# Zone of a Workout Day the client didn't send (ADR 0005): the one Home always showed
FALLBACK_ZONE = ZoneInfo('America/New_York')


def fallback_workout_day(when):
  """The Workout Day of a (timezone-aware) timestamp whose user's own date is unknown."""
  return timezone.localdate(when, FALLBACK_ZONE)


class Workout(models.Model):
  user = models.ForeignKey(User, on_delete=models.CASCADE)
  date = models.DateTimeField(default=timezone.now)
  # Workout Day (ADR 0005): the user's calendar date when it was done, fixed on create. Days and weeks
  # read it; `date` only orders workouts
  workout_day = models.DateField()
  name = models.CharField(max_length=100, default="Untitled Workout")
  total_volume = models.PositiveIntegerField(default=0)
  # When it was stored, whatever `date` says: a Strength Goal is reached only by a workout saved after it was set
  # (db_default: an older release that doesn't know the column can still save)
  saved_at = models.DateTimeField(auto_now_add=True, db_default=Now())

  def __str__(self):
    return f"{self.user.username}'s workout on {self.date}"

  def save(self, *args, **kwargs):
    if self.workout_day is None:
      self.workout_day = fallback_workout_day(self.date)
    super().save(*args, **kwargs)

class PerformedExercise(models.Model):
  workout = models.ForeignKey(Workout, on_delete=models.CASCADE, related_name='performed_exercises')
  exercise = models.ForeignKey(Exercise, on_delete=models.CASCADE)
  sets = models.IntegerField()
  reps_per_set = models.JSONField()  # e.g., [10, 8, 8]
  weights_per_set = models.JSONField(blank=True, null=True)  # e.g., [100, 100, 90]
  # Rows of one workout sharing a non-null value form a superset (null = standalone)
  superset_group = models.PositiveIntegerField(null=True, blank=True)
  # Cardio Entry (exercise category == cardio): sets=0, reps/weights = [] (ADR 0001)
  DISTANCE_UNITS = [('mi', 'Miles'), ('km', 'Kilometers')]
  duration_sec = models.PositiveIntegerField(null=True, blank=True)
  distance = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
  distance_unit = models.CharField(max_length=2, choices=DISTANCE_UNITS, null=True, blank=True)
  # Weight Unit the weights were entered in (ADR 0002): required for strength, null for cardio
  weight_unit = models.CharField(max_length=2, choices=WEIGHT_UNITS, null=True, blank=True)
  # Body Weight Used (ADR 0003): snapshot of the user's Body Weight Entry on/before the workout's date,
  # set by the server on create for a Bodyweight Exercise (as entered, ADR 0002); never recomputed
  body_weight_used = models.DecimalField(max_digits=5, decimal_places=1, null=True, blank=True)
  body_weight_used_unit = models.CharField(max_length=2, choices=WEIGHT_UNITS, null=True, blank=True)

  class Meta:
    ordering = ['id']  # list order = order logged (superset member order)

  def __str__(self):
    return f"{self.exercise.name} in {self.workout} ({self.sets} sets)"

class WorkoutTemplate(models.Model):
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='workout_templates')
  name = models.CharField(max_length=100)
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    ordering = ['-created_at', '-id']

  def __str__(self):
    return f"{self.name} ({self.user.username})"


class TemplateExercise(models.Model):
  template = models.ForeignKey(WorkoutTemplate, on_delete=models.CASCADE, related_name='exercises')
  exercise = models.ForeignKey(Exercise, on_delete=models.CASCADE)
  order = models.PositiveIntegerField()
  target_sets = models.PositiveIntegerField(null=True, blank=True)  # null for cardio (no target)
  # Rows of one template sharing a non-null value form a superset (null = standalone)
  superset_group = models.PositiveIntegerField(null=True, blank=True)

  class Meta:
    ordering = ['order', 'id']

  def __str__(self):
    target = f" x{self.target_sets}" if self.target_sets is not None else ""
    return f"{self.exercise.name}{target} in {self.template.name}"


class BodyWeightEntry(models.Model):
  """The user's body weight on a date (at most one per day); stored in the unit entered (ADR 0002)."""
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='body_weight_entries')
  date = models.DateField()
  weight = models.DecimalField(max_digits=5, decimal_places=1)
  weight_unit = models.CharField(max_length=2, choices=WEIGHT_UNITS)

  class Meta:
    ordering = ['-date']
    constraints = [
      models.UniqueConstraint(fields=['user', 'date'], name='unique_body_weight_per_user_date'),
    ]

  def __str__(self):
    return f"{self.user.username}: {self.weight} {self.weight_unit} on {self.date}"


class StrengthGoal(models.Model):
  """A target set (weight x reps) on one strength exercise; for a Bodyweight Exercise `weight` is the added
  weight (0 allowed). Kept in the unit entered (ADR 0002). Private: never on a social payload."""
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='strength_goals')
  exercise = models.ForeignKey(Exercise, on_delete=models.CASCADE, related_name='+')
  weight = models.DecimalField(max_digits=6, decimal_places=2, validators=[MinValueValidator(0)])
  weight_unit = models.CharField(max_length=2, choices=WEIGHT_UNITS)
  reps = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(12)])
  deadline = models.DateField(null=True, blank=True)
  created_at = models.DateTimeField(auto_now_add=True)
  # When the target was set or last changed: only workouts saved after this can reach it
  counts_from = models.DateTimeField(default=timezone.now, db_default=Now())
  # The workout that reached it and its Workout Day; null = active. Kept by StrengthGoalService.sync_reached
  reached_workout = models.ForeignKey(Workout, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
  reached_on = models.DateField(null=True, blank=True)
  # Best Estimated 1RM (lb) when the goal was set, where its bar starts; null = none yet
  start_e1rm = models.FloatField(null=True, blank=True)
  # Bodyweight Exercise: the user's body weight when the goal was set, so the target's load never moves
  # (as on a performed exercise, ADR 0003); null = none known, progress then counts added weight only
  body_weight_used = models.DecimalField(max_digits=5, decimal_places=1, null=True, blank=True)
  body_weight_used_unit = models.CharField(max_length=2, choices=WEIGHT_UNITS, null=True, blank=True)

  class Meta:
    ordering = ['created_at', 'id']

  def __str__(self):
    return f"{self.user.username}: {self.exercise.name} {self.weight} {self.weight_unit} x {self.reps}"


class HabitGoal(models.Model):
  """
  Workout Days per week a user aims for, from the week of `starts_on` (a Monday) until their next row.
  Null `days_per_week` = no goal from then on. Past rows are kept: each week is judged by the goal it had.
  """
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='habit_goals')
  starts_on = models.DateField()
  days_per_week = models.PositiveSmallIntegerField(
    null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(7)],
  )

  class Meta:
    ordering = ['starts_on']
    constraints = [
      models.UniqueConstraint(fields=['user', 'starts_on'], name='unique_habit_goal_per_user_week'),
    ]

  def __str__(self):
    return f"{self.user.username}: {self.days_per_week or 'no'} days per week from {self.starts_on}"


class SetGoal(models.Model):
  """
  How many Weekly Sets a user aims for in one muscle group (the numbers: set_goal_service). Private.
  `suggested`: worked out from their history, not picked by them. No row: too little training to suggest one yet.
  Only the current goal is kept.
  """
  class Level(models.TextChoices):
    FOCUS = 'focus', 'Focus'
    NORMAL = 'normal', 'Normal'
    MAINTAIN = 'maintain', 'Maintain'
    OFF = 'off', 'Off'

  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='set_goals')
  muscle_group = models.CharField(max_length=20, choices=Exercise.MUSCLE_GROUPS)
  level = models.CharField(max_length=10, choices=Level.choices)
  suggested = models.BooleanField(default=False)

  class Meta:
    constraints = [
      models.UniqueConstraint(fields=['user', 'muscle_group'], name='unique_set_goal_per_user_group'),
    ]

  def __str__(self):
    return f"{self.user.username}: {self.muscle_group} {self.level}"


class Break(models.Model):
  """
  1-4 whole weeks off from `starts_on` (a Monday), skipped by the Streak. A user's Breaks have at least one week
  between them (see BreakService).
  """
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='breaks')
  starts_on = models.DateField()
  weeks = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(4)])

  class Meta:
    ordering = ['starts_on']
    constraints = [
      models.UniqueConstraint(fields=['user', 'starts_on'], name='unique_break_per_user_week'),
    ]

  @property
  def ends_on(self):
    """The Sunday it ends."""
    return self.starts_on + timedelta(days=7 * self.weeks - 1)

  def __str__(self):
    return f"{self.user.username}: Break from {self.starts_on} to {self.ends_on}"


class NextStepDismissal(models.Model):
  """"Not now" on a Next Step: how often and when last, per topic (see next_step_service). Private to the user."""
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='next_step_dismissals')
  topic = models.CharField(max_length=32)  # 'habit' | 'lift:<exercise id>' | 'muscle:<group>'
  count = models.PositiveSmallIntegerField()  # 0 = cleared by a new Strength Goal on the exercise
  last_dismissed_on = models.DateField()  # the user's local date

  class Meta:
    constraints = [
      models.UniqueConstraint(fields=['user', 'topic'], name='unique_next_step_dismissal_per_user_topic'),
    ]

  @staticmethod
  def lift_topic(exercise_id):
    return f'lift:{exercise_id}'

  def __str__(self):
    return f"{self.user.username}: not now x{self.count} for {self.topic}"


class Friendship(models.Model):
  """A mutual Friendship: one row per pair, lower user id first (see FriendshipService)."""
  user_low = models.ForeignKey(User, on_delete=models.CASCADE, related_name='+')
  user_high = models.ForeignKey(User, on_delete=models.CASCADE, related_name='+')
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    constraints = [
      models.UniqueConstraint(fields=['user_low', 'user_high'], name='unique_friendship_pair'),
      models.CheckConstraint(condition=models.Q(user_low__lt=models.F('user_high')), name='friendship_low_id_first'),
    ]

  def __str__(self):
    return f"{self.user_low.username} <-> {self.user_high.username}"


class FriendRequest(models.Model):
  """A pending Friend Request; deleted once accepted, declined or cancelled (decline leaves no trace)."""
  from_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_friend_requests')
  to_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='received_friend_requests')
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    ordering = ['-created_at', '-id']
    constraints = [
      models.UniqueConstraint(fields=['from_user', 'to_user'], name='unique_pending_friend_request'),
    ]

  def __str__(self):
    return f"{self.from_user.username} -> {self.to_user.username}"


class Crew(models.Model):
  """A named group of up to 8 users (ADR 0007). Exists only as long as it has a member."""
  name = models.CharField(max_length=30)
  started_on = models.DateField()  # the first member's own date

  def __str__(self):
    return self.name


class CrewMember(models.Model):
  """One user's place in a Crew; one-to-one, so at most one Crew per user."""
  crew = models.ForeignKey(Crew, on_delete=models.CASCADE, related_name='members')
  user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='crew_membership')
  joined_on = models.DateField()  # the user's own date
  # "Not now" on a Crew Challenge: the Monday of the week it is hidden for
  challenge_hidden_for = models.DateField(null=True, blank=True)

  def __str__(self):
    return f"{self.user.username} in {self.crew.name}"


class CrewWeek(models.Model):
  """One counted week of a Crew: its target, fixed when the week's first visitor opens it."""
  crew = models.ForeignKey(Crew, on_delete=models.CASCADE, related_name='weeks')
  starts_on = models.DateField()  # a Monday
  target = models.PositiveSmallIntegerField()  # trained days; 0 = nobody counted yet, so there is no target
  departed_days = models.PositiveSmallIntegerField(default=0)  # trained days of members who have left since

  class Meta:
    ordering = ['starts_on']
    constraints = [
      models.UniqueConstraint(fields=['crew', 'starts_on'], name='unique_week_per_crew'),
    ]

  def __str__(self):
    return f"{self.crew.name}: week of {self.starts_on}"


@receiver(pre_delete, sender=CrewMember)
def keep_departing_days(instance, **kwargs):
  """
  What the Crew did together stays, whether a member leaves or their account is removed; their place in its
  challenges goes.
  """
  # the services import these models
  from .services.crew_challenge_service import leave_challenges_of
  from .services.crew_service import keep_days_of
  keep_days_of(instance)
  leave_challenges_of(instance)


@receiver(post_delete, sender=CrewMember)
def end_empty_crew(instance, **kwargs):
  """The last one out ends the Crew, whether they left or their account was removed."""
  crew = Crew.objects.select_for_update().filter(pk=instance.crew_id).first()
  if crew and not crew.members.exists():
    crew.delete()


class CrewChallenge(models.Model):
  """What the members who join it set out to do in one week; one per Crew and week. Its progress is never stored."""
  DAYS = 'days'  # everyone trains `amount` days
  SETS = 'sets'  # `amount` sets of `muscle_group` together
  KINDS = [(DAYS, 'Days each'), (SETS, 'Sets together')]

  crew = models.ForeignKey(Crew, on_delete=models.CASCADE, related_name='challenges')
  kind = models.CharField(max_length=4, choices=KINDS)
  amount = models.PositiveSmallIntegerField()
  muscle_group = models.CharField(max_length=20, null=True, blank=True)  # sets only
  starts_on = models.DateField()  # a Monday
  proposed_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='proposed_challenges')
  reached_on = models.DateField(null=True)  # only fixed once someone in it has left the Crew; else derived
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    ordering = ['starts_on']
    constraints = [
      models.UniqueConstraint(fields=['crew', 'starts_on'], name='unique_challenge_per_crew_week'),
    ]

  def __str__(self):
    return f"{self.crew.name}: {self.amount} {self.kind}, week of {self.starts_on}"


class ChallengeMember(models.Model):
  """Who is in a Crew Challenge. Never shown to anyone, only counted."""
  challenge = models.ForeignKey(CrewChallenge, on_delete=models.CASCADE, related_name='members')
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='challenge_memberships')
  joined_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    constraints = [
      models.UniqueConstraint(fields=['challenge', 'user'], name='unique_member_per_challenge'),
    ]

  def __str__(self):
    return f"{self.user.username} in {self.challenge}"


class CrewInvitation(models.Model):
  """A pending invitation to a Crew; deleted once accepted, declined or withdrawn (decline leaves no trace)."""
  crew = models.ForeignKey(Crew, on_delete=models.CASCADE, related_name='invitations')
  from_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sent_crew_invitations')
  to_user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='received_crew_invitations')
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    ordering = ['-created_at', '-id']
    constraints = [
      models.UniqueConstraint(fields=['crew', 'from_user', 'to_user'], name='unique_pending_crew_invitation'),
    ]

  def __str__(self):
    return f"{self.from_user.username} -> {self.to_user.username} ({self.crew.name})"


class Kudos(models.Model):
  """
  One user's Reaction to a friend's Workout: one per workout, of one kind; never on their own. Deleted with
  the workout. `created_at` stays when the kind changes, so a change is not new on the Friends badge.
  """
  class Kind(models.TextChoices):
    KUDOS = 'kudos', 'Kudos'
    STRONG = 'strong', 'Strong'
    FIRE = 'fire', 'Fire'

  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='kudos_given')
  workout = models.ForeignKey(Workout, on_delete=models.CASCADE, related_name='kudos')
  # (db_default: an older release that doesn't know the column can still save)
  kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.KUDOS, db_default=Kind.KUDOS)
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    ordering = ['created_at', 'id']
    constraints = [
      models.UniqueConstraint(fields=['user', 'workout'], name='unique_kudos_per_user_workout'),
    ]

  def __str__(self):
    return f"{self.user.username} {self.kind} workout {self.workout_id}"


class WorkoutComment(models.Model):
  """A short plain text on a Workout, by its owner or a friend of theirs. Deleted with the workout."""
  MAX_LENGTH = 200

  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='workout_comments')
  workout = models.ForeignKey(Workout, on_delete=models.CASCADE, related_name='comments')
  text = models.CharField(max_length=MAX_LENGTH)
  client_id = models.UUIDField()  # made by the client, so that a retried send is not a second comment
  created_at = models.DateTimeField(auto_now_add=True)
  # A reply: the top comment it is under (never itself a reply), and whom it answers
  parent = models.ForeignKey('self', on_delete=models.CASCADE, null=True, related_name='replies')
  reply_to_user = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='+')

  class Meta:
    ordering = ['created_at', 'id']
    indexes = [models.Index(fields=['workout', 'created_at'], name='comment_workout_created')]
    constraints = [
      models.UniqueConstraint(fields=['user', 'client_id'], name='unique_comment_per_user_client_id'),
    ]

  def __str__(self):
    return f"{self.user.username} on workout {self.workout_id}"


class CommentLike(models.Model):
  """One user's heart on someone else's comment."""
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='comment_likes')
  comment = models.ForeignKey(WorkoutComment, on_delete=models.CASCADE, related_name='likes')
  created_at = models.DateTimeField(auto_now_add=True)

  class Meta:
    constraints = [
      models.UniqueConstraint(fields=['user', 'comment'], name='unique_like_per_user_comment'),
    ]

  def __str__(self):
    return f"{self.user.username} likes comment {self.comment_id}"


class NotificationSettings(models.Model):
  """Which notifications a user wants, on all their devices. Made with the first device or change; also the sender's lock."""
  user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='notification_settings')
  comments = models.BooleanField(default=True, db_default=True)
  requests = models.BooleanField(default=True, db_default=True)  # friend requests and Crew invitations
  reactions = models.BooleanField(default=False, db_default=False)

  def __str__(self):
    return f"{self.user.username}'s notifications"


class PushSubscription(models.Model):
  """A device (browser) with notifications on; it belongs to whoever turned them on there last."""
  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='push_subscriptions')
  endpoint = models.CharField(max_length=1000, unique=True)  # secret: whoever has it can reach the device
  p256dh = models.CharField(max_length=100)
  auth = models.CharField(max_length=30)
  time_zone = models.CharField(max_length=64)  # IANA name, for the quiet hours
  created_at = models.DateTimeField()  # when it was last registered

  def __str__(self):
    return f"{self.user.username}'s device {self.pk}"


class PushOutbox(models.Model):
  """Something to notify a user of. Kept for a day; only points at the comment etc., which is read when it is sent."""
  class Kind(models.TextChoices):
    COMMENT = 'comment', 'Comment'
    REACTION = 'reaction', 'Reaction'
    FRIEND_REQUEST = 'friend_request', 'Friend request'
    CREW_INVITATION = 'crew_invitation', 'Crew invitation'

  user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='push_outbox')
  kind = models.CharField(max_length=20, choices=Kind.choices)
  # No foreign key: it may be gone by the time it is sent, and an older release could not delete it
  subject_id = models.BigIntegerField()
  # What one notification is about (a workout's comments, say): rows with the same tag go as one
  tag = models.CharField(max_length=40)
  created_at = models.DateTimeField(auto_now_add=True)
  due_at = models.DateTimeField(null=True)  # null = nothing left to do
  sent_at = models.DateTimeField(null=True)  # the first try
  tries = models.PositiveSmallIntegerField(default=0)
  retry_on = models.JSONField(null=True)  # ids of the devices the last try failed on

  def __str__(self):
    return f"{self.kind} {self.subject_id} for {self.user.username}"

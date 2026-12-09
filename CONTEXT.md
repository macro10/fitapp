# FitApp

Personal workout logging: a user records the exercises and sets they perform in a session, then reviews progress over time.

## Language

**Workout**:
One training session by a user on a date, made of performed exercises.
_Avoid_: Session, log

A workout of only cardio is still a workout.

**Exercise Kind**:
Whether an exercise is Strength or Cardio; it decides what a performed exercise of it records. Fixed per exercise.
_Avoid_: Type, mode

**Performed Exercise**:
One exercise as done within a workout: a list of sets for a strength exercise, or one cardio entry for a cardio exercise.
_Avoid_: Workout exercise

**Set**:
One continuous effort of an exercise: a rep count at a weight. For a bodyweight exercise the weight is the added weight (0 or more).

**Bodyweight Exercise**:
A strength exercise whose load is its Body Weight Share of the user's body weight plus any added weight. Still Exercise Kind Strength; assisted (negative) weight is not modelled. Catalog exercises are flagged from a reviewed list; a custom exercise is flagged (with its share) at creation and fixed afterwards.
_Avoid_: Calisthenics, body-only exercise, a third Exercise Kind

**Body Weight Share**:
The percentage of body weight a Bodyweight Exercise moves, in 10% steps from 10 to 100 (e.g. 100% pull-ups, 70% push-ups, 50% sit-ups, 30% leg raises). Fixed per exercise; no per-user override.
_Avoid_: Tier, bodyweight factor, multiplier

**Body Weight Used**:
The body weight a bodyweight performed exercise counts as load: the user's Body Weight Entry on or before the workout's date, however old, fixed when the workout is saved. Later edits to entries never change it. Absent when the user had no entry (or skipped the weigh-in) and on workouts saved before it existed; never backfilled. The performed exercise then counts its logged weight only, as any strength exercise.

**Cardio Entry**:
The record of a cardio performed exercise: a duration and an optional distance (in miles or km). One per performed exercise; no intervals.
_Avoid_: Cardio set, interval, lap

**Pace**:
Duration divided by distance for a cardio entry; always derived, never recorded.

**Estimated 1RM**:
The heaviest single rep a set implies, computed from its weight and reps (Epley); always derived, never recorded. A set at weight 0 has none. For a bodyweight exercise the weight is Body Weight Share × Body Weight Used plus added weight; without a Body Weight Used it is the logged weight alone, as for any strength set.
_Avoid_: e1RM, max, calculated max

**Personal Record (PR)**:
A best for one exercise that beats every earlier workout's best. Strength kinds: heaviest weight (top set) and best estimated 1RM. Bodyweight exercises: most reps in one set, heaviest added weight (only when some was added, and only on performed exercises with a Body Weight Used), and best estimated 1RM. Cardio kinds: longest distance and fastest pace. Always derived from logged workouts, so deleting a workout changes PR history.
_Avoid_: Record, best (alone), achievement

**Body Weight Entry**:
The user's body weight on a date; at most one per day (a later entry that day replaces it). It is load only for bodyweight exercises (as Body Weight Used); it never changes any other exercise's weight, volume, or estimated 1RM.
_Avoid_: Weigh-in, bodyweight log

**Weight Unit**:
The user's single preference of lb or kg, used to show every weight in the app.
_Avoid_: Units setting (ambiguous with distance)

**Volume**:
Sum of reps × weight over a workout's sets. Cardio contributes nothing. A bodyweight exercise's sets count Body Weight Share × Body Weight Used plus added weight; without a Body Weight Used they count the logged weight only.
_Avoid_: Load, tonnage

**Superset**:
Two or more strength performed exercises in one workout done in rotation (one set of each in turn) instead of finishing all sets of one before the next. Members may end with different set counts.
_Avoid_: Circuit, tri-set, giant set, pairing

**Round**:
One pass through every active member of a superset, one set each.
_Avoid_: Cycle, lap

**Template**:
A saved, reusable list of exercises for starting a new workout, with a target set count per strength exercise (cardio exercises carry no target) and their superset grouping.
_Avoid_: Routine, program, plan

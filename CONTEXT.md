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
One continuous effort of an exercise: a rep count at a weight.

**Cardio Entry**:
The record of a cardio performed exercise: a duration and an optional distance (in miles or km). One per performed exercise; no intervals.
_Avoid_: Cardio set, interval, lap

**Pace**:
Duration divided by distance for a cardio entry; always derived, never recorded.

**Estimated 1RM**:
The heaviest single rep a set implies, computed from its weight and reps (Epley); always derived, never recorded. A set at weight 0 has none.
_Avoid_: e1RM, max, calculated max

**Personal Record (PR)**:
A best for one exercise that beats every earlier workout's best. Strength kinds: heaviest weight (top set) and best estimated 1RM. Cardio kinds: longest distance and fastest pace. Always derived from logged workouts, so deleting a workout changes PR history.
_Avoid_: Record, best (alone), achievement

**Body Weight Entry**:
The user's body weight on a date; at most one per day (a later entry that day replaces it). Tracked only; it never changes exercise weight, volume, or estimated 1RM.
_Avoid_: Weigh-in, bodyweight log

**Weight Unit**:
The user's single preference of lb or kg, used to show every weight in the app.
_Avoid_: Units setting (ambiguous with distance)

**Volume**:
Sum of reps × weight over a workout's sets. Cardio contributes nothing.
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

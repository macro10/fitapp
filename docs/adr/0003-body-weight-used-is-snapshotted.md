# Body Weight Used is snapshotted on the performed exercise

A performed exercise of a Bodyweight Exercise stores the Body Weight Used (weight and unit as entered, per ADR 0002): the user's Body Weight Entry on or before the workout's date at the moment the workout is saved, or nothing when there was none. Volume, estimated 1RM and PRs read that stored value. We chose this over looking the entry up live on every read because a workout's numbers must not shift when a Body Weight Entry is later corrected or deleted, and because `total_volume` is precomputed, so a live lookup would force recalculating workouts on every entry change.

The load is the exercise's Body Weight Share (10–100% in 10% steps, fixed per exercise) times the stored body weight, plus added weight. We store the raw body weight, not the computed load, so the share stays a property of the exercise and the snapshot means one thing for every exercise.

## Consequences

- Workouts saved before this feature, and ones saved with no Body Weight Entry, have no Body Weight Used and are never backfilled: they count only what was logged.
- Fixing a wrong Body Weight Entry does not fix workouts already saved with it.
- The user's old bodyweight rows already hold a typed body weight (or a share of it) as the logged weight, so their numbers stay close to the new ones and need no cleanup; a user who logged 0 will see volume step up from rollout.

# Weights are stored in the unit they were entered in

Each `PerformedExercise` and each body weight entry stores a `weight_unit` (`lb`|`kg`) next to its weights; existing rows are migrated to `lb`. Weights are kept exactly as entered and converted only for display (into the user's Weight Unit preference) and for comparisons (PRs, est. 1RM, charts). We chose this over one canonical stored unit because converting on input loses precision (61.2 kg → 134.9 lb → 61.19 kg) and makes flipping the preference lossy; it mirrors how cardio already stores `distance_unit` per entry (ADR 0001).

## Consequences

- Every cross-row calculation (volume, PRs, est. 1RM, "vs last", analytics) must convert to a common unit first; mixing raw numbers is a bug.
- `Workout.total_volume` stays precomputed in a single canonical unit (lb) and is converted for display.
- A performed exercise's sets all share one unit.

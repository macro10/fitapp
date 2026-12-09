# Cardio fields live on PerformedExercise

A cardio performed exercise is stored as a `PerformedExercise` row with nullable `duration_sec`, `distance` and `distance_unit` filled in and `sets=0`, `reps_per_set=[]`, `weights_per_set=[]`. The exercise's Kind (from `Exercise.category`) decides which shape is valid, enforced in the serializer. We chose this over a separate one-to-one `CardioEntry` table because the nested atomic workout create, history endpoint, ordering and draft flow all keep working unchanged, and v1 cardio is only two metrics.

## Consequences

- Strength-only code (volume, PRs, templates' `target_sets`, set grouping) must branch on Kind rather than assume `sets >= 1`.
- If cardio grows many metrics (intervals, HR, calories, incline), revisit: move them into a separate table or a JSON field rather than adding more nullable columns.

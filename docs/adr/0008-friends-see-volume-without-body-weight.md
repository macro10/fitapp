# Friends see volume without body weight

A workout's volume counts the Body Weight Used of its Bodyweight Exercises (ADR 0003), and a friend also sees every set's reps and added weight. With both, one division gives the owner's body weight, which the app promises never to show. So for anyone but the owner, the Feed and the shared workout answer a volume from logged (added) weights only. The owner's volume, and the stored `total_volume`, stay as they are.

## Considered options

- **Hide the volume of workouts with a Bodyweight Exercise**: also safe, but most mixed workouts would lose a number that is mostly barbell work.
- **Store a second total**: one more number to keep in step with the rows, for something the Feed can add up from rows it reads anyway.

## Consequences

- The owner and a friend see different volumes for the same workout. A workout of only unweighted Bodyweight Exercises has no volume for a friend, and shows none rather than 0.
- `visible_volume_lb` is the only way to a workout's volume in an answer about another user; `total_volume` is for the owner's own.
- A friend still sees that a Bodyweight Exercise's estimated 1RM is a record, without a number. Whether it is one can depend on body weight (more reps against more added weight), so it hints at a range. We accept that.

# Crew members see trained days without a Friendship

Until now a Friendship was the only way to see anything about another user. A Crew needs one shared count, and Friendships are pairs: two members may not be friends with each other. So joining a Crew, which is always a choice, lets its members see each other's username and trained days. Workouts, records and everything else still need a Friendship.

## Considered options

- **A crew is simply your friends**: nothing to set up, but every user would see a different count, target and streak.
- **Only mutual friends can form a crew**: no new visibility, but one missing Friendship blocks the whole group.

## Consequences

- There are two cross-user read checks: friend, and fellow Crew member. The second one only ever guards trained days.
- Crew numbers come from Workout Days, never from a Habit Goal, Streak or Break, which stay private.

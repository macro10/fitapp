# The Workout Day is stored, not derived

Each workout stores the calendar date on which it was done, in the user's time zone at that moment, next to its timestamp. Weeks, the Habit Goal, Streaks and day labels read that stored date. We chose this over deriving the day from the timestamp, either in one fixed zone (Home used New York, weekly analytics used UTC) or in the viewer's current zone (Top Workouts), because a derived day moves a workout to another day or week when the user travels, and a Streak must not change because of a flight.

## Consequences

- Workouts saved before this get their day from their timestamp in America/New_York, the zone Home always showed. Ones done elsewhere may be a day off.
- Timestamps still order workouts; only day and week grouping use the Workout Day.
- The client must send the day, since the server cannot know the user's zone.

// Keys of the kept pages that show a workout's sets, and what happens to them when a workout is deleted.
import { FEED_KEY, friendWorkoutKey } from "./keptFriends";
import { dropKept, dropKeptStartingWith, getKept, setKept } from "./keptPages";

export const workoutKey = (id) => `workout:${id}`; // the workout, or null: not found
const EXERCISE_PREFIX = "exercise:";
export const exerciseKey = (id) => `${EXERCISE_PREFIX}${id}`; // { records, sessions }, or null: not found
export const STRENGTH_GOALS_KEY = "strength-goals";
export const REACHED_GOALS_KEY = "reached-goals";

/** After a delete: its own page is "not found", the Feed loses it, and what was worked out from it loads afresh. */
export function forgetWorkout(id) {
  setKept(workoutKey(id), null);
  setKept(friendWorkoutKey(id), null);
  const feed = getKept(FEED_KEY);
  if (feed) setKept(FEED_KEY, { ...feed, items: feed.items.filter((i) => i.workout_id !== id) });
  dropKeptStartingWith(EXERCISE_PREFIX);
  dropKept(STRENGTH_GOALS_KEY); // a goal it had reached is active again
  dropKept(REACHED_GOALS_KEY);
}

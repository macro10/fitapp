// Keys of the kept pages that show a workout's sets, and what happens to them when a workout is deleted.
import { FEED_KEY, friendWorkoutKey, keepName } from "./keptFriends";
import { dropKept, dropKeptStartingWith, getKept, setKept } from "./keptPages";

export const workoutKey = (id) => `workout:${id}`; // the workout, or null: not found
const EXERCISE_PREFIX = "exercise:";
export const exerciseKey = (id) => `${EXERCISE_PREFIX}${id}`; // { records, sessions }, or null: not found
export const howToKey = (id) => `how-to:${id}`; // the whole exercise, with pictures, steps and note
export const STRENGTH_GOALS_KEY = "strength-goals";
export const REACHED_GOALS_KEY = "reached-goals";
export const areaKey = (group) => `area:${group}`; // the Area page of a muscle group
const RECAP_PREFIX = "recap:";
export const recapKey = (monday) => `${RECAP_PREFIX}${monday}`; // a week's recap, or null: there is none
export const RECAPS_KEY = `${RECAP_PREFIX}list`;
export const RECAP_CARD_KEY = "recap-card"; // never dropped: Home would jump; it refreshes the card quietly itself
// The Progress cards worked out from sets
const PROGRESS_KEYS = ["best-lifts", "next-step", "muscle-balance"];

/** After a delete: its own page is "not found", the Feed loses it, and what was worked out from it loads afresh. */
export function forgetWorkout(id) {
  setKept(workoutKey(id), null);
  setKept(friendWorkoutKey(id), null);
  const feed = getKept(FEED_KEY);
  if (feed) setKept(FEED_KEY, { ...feed, items: feed.items.filter((i) => i.workout_id !== id) });
  dropKeptStartingWith(EXERCISE_PREFIX);
  dropKeptStartingWith(RECAP_PREFIX);
  dropKept(STRENGTH_GOALS_KEY); // a goal it had reached is active again
  dropKept(REACHED_GOALS_KEY);
}

/** After a rename, with the workout as the server answered: every kept page that shows its name. */
export function keepRenamed(workout) {
  if (getKept(workoutKey(workout.id))) setKept(workoutKey(workout.id), workout);
  keepName(workout.id, workout.name);
  dropKeptStartingWith("area:");
}

/** After its contents changed, with the workout as the server answered: all that was worked out from it loads afresh. */
export function keepReplaced(workout) {
  setKept(workoutKey(workout.id), workout);
  dropKeptStartingWith(EXERCISE_PREFIX);
  dropKeptStartingWith(RECAP_PREFIX);
  dropKeptStartingWith("area:");
  [friendWorkoutKey(workout.id), FEED_KEY, STRENGTH_GOALS_KEY, REACHED_GOALS_KEY, ...PROGRESS_KEYS].forEach(dropKept);
}

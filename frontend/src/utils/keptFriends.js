// The Feed and the opened friends' workouts as kept pages, and Kudos reaching both.
import { getKept, setKept } from "./keptPages";

export const FEED_KEY = "feed"; // { items, next, hasFriends, pages }
export const friendWorkoutKey = (id) => `friend-workout:${id}`; // the workout, or null: not available

/** Kudos as the server just answered, so the Feed and the workout's page agree whichever is opened next. */
export function keepKudos(workoutId, { kudos_count, kudoed_by_me, kudos }) {
  const feed = getKept(FEED_KEY);
  if (feed?.items.some((i) => i.workout_id === workoutId)) {
    const items = feed.items.map((i) => (i.workout_id === workoutId ? { ...i, kudos_count, kudoed_by_me } : i));
    setKept(FEED_KEY, { ...feed, items });
  }
  const workout = getKept(friendWorkoutKey(workoutId));
  if (workout) setKept(friendWorkoutKey(workoutId), { ...workout, kudos_count, kudoed_by_me, kudos: kudos || [] });
}

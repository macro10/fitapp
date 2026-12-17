// The Feed and the opened friends' workouts as kept pages, and reactions reaching both.
import { getKept, setKept } from "./keptPages";

export const FRIENDS_KEY = "friends"; // { friends, incoming, outgoing }
export const REQUEST_COUNT_KEY = "friend-request-count"; // from the badge; null while it is first asked for
export const FEED_KEY = "feed"; // { items, next, hasFriends, pages }
export const friendWorkoutKey = (id) => `friend-workout:${id}`; // the workout, or null: not available

/** Reactions as the server just answered, so the Feed and the workout's page agree whichever is opened next. */
export function keepReactions(workoutId, { kudos = [], reacted_by, ...counts }) {
  const feed = getKept(FEED_KEY);
  if (feed?.items.some((i) => i.workout_id === workoutId)) {
    const items = feed.items.map((i) => (i.workout_id === workoutId ? { ...i, ...counts } : i));
    setKept(FEED_KEY, { ...feed, items });
  }
  const workout = getKept(friendWorkoutKey(workoutId));
  if (workout) setKept(friendWorkoutKey(workoutId), { ...workout, ...counts, kudos, reacted_by });
}

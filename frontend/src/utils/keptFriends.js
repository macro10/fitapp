// The Feed and the opened friends' workouts as kept pages, and reactions and comments reaching both.
import { getKept, setKept } from "./keptPages";

export const FRIENDS_KEY = "friends"; // { friends, incoming, outgoing }
export const REQUEST_COUNT_KEY = "friend-request-count"; // from the badge; null while it is first asked for
export const FEED_KEY = "feed"; // { items, next, hasFriends, crewMoments, pages }
export const friendWorkoutKey = (id) => `friend-workout:${id}`; // the workout, or null: not available
export const commentsKey = (id) => `friend-workout:${id}:comments`; // oldest first, or null: not available

/** `change`: the workout's Feed Item → the fields that are different now. */
function changeFeedItem(workoutId, change) {
  const feed = getKept(FEED_KEY);
  if (!feed?.items.some((i) => i.workout_id === workoutId)) return;
  const items = feed.items.map((i) => (i.workout_id === workoutId ? { ...i, ...change(i) } : i));
  setKept(FEED_KEY, { ...feed, items });
}

/** After a rename of one's own workout. */
export function keepName(workoutId, name) {
  changeFeedItem(workoutId, () => ({ name }));
  const workout = getKept(friendWorkoutKey(workoutId));
  if (workout) setKept(friendWorkoutKey(workoutId), { ...workout, name });
}

/** Reactions as the server just answered, so the Feed and the workout's page agree whichever is opened next. */
export function keepReactions(workoutId, { kudos = [], reacted_by, ...counts }) {
  changeFeedItem(workoutId, () => counts);
  const workout = getKept(friendWorkoutKey(workoutId));
  if (workout) setKept(friendWorkoutKey(workoutId), { ...workout, ...counts, kudos, reacted_by });
}

function keepComments(workoutId, comments) {
  setKept(commentsKey(workoutId), comments);
  changeFeedItem(workoutId, () => ({
    comment_count: comments.length,
    latest_comment: comments[comments.length - 1] ?? null,
  }));
}

/** A comment the server has taken. */
export function keepSentComment(workoutId, comment) {
  const comments = getKept(commentsKey(workoutId));
  if (comments) {
    keepComments(workoutId, comments.some((c) => c.id === comment.id) ? comments : [...comments, comment]);
  } else { // the others aren't loaded
    changeFeedItem(workoutId, (item) => ({ comment_count: (item.comment_count || 0) + 1, latest_comment: comment }));
  }
}

export function keepDeletedComment(workoutId, commentId) {
  const comments = getKept(commentsKey(workoutId));
  if (comments) keepComments(workoutId, comments.filter((c) => c.id !== commentId));
}

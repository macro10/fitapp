// The Feed, friends' pages and the opened friends' workouts as kept pages, and reactions and comments reaching all of them.
import { CREW_KEY } from "./crew";
import { dropKept, dropKeptStartingWith, getKept, keptKeysStartingWith, setKept } from "./keptPages";
import { facesFrom } from './reactions';

export const FRIENDS_KEY = "friends"; // { friends, incoming, outgoing }
export const REQUEST_COUNT_KEY = "friend-request-count"; // from the badge; null while it is first asked for
export const FEED_KEY = "feed"; // { items, next, hasFriends, crewMoments, challengeMoments, pages }
export const friendPageKey = (userId) => `friend-page:${userId}`; // { user, weeks, lifts, today }, or null: not available
export const friendFeedKey = (userId) => `friend-feed:${userId}`; // as the Feed, with their workouts only
export const friendLiftsKey = (userId) => `friend-lifts:${userId}`; // true: all the lifts you both do are shown
export const friendWorkoutKey = (id) => `friend-workout:${id}`; // the workout, or null: not available
export const commentsKey = (id) => `friend-workout:${id}:comments`; // oldest first, or null: not available

/** For what a notification can lead to, when that page is open already: it loads again. */
export function dropNotified() {
  [FRIENDS_KEY, CREW_KEY].forEach(dropKept);
  dropKeptStartingWith(friendWorkoutKey("")); // their comments too
}

/** In the Feed and on the friend's page. `change`: the workout's Feed Item → the fields that are different now. */
function changeFeedItem(workoutId, change) {
  for (const key of [FEED_KEY, ...keptKeysStartingWith(friendFeedKey(""))]) {
    const feed = getKept(key);
    if (!feed?.items.some((i) => i.workout_id === workoutId)) continue;
    const items = feed.items.map((i) => (i.workout_id === workoutId ? { ...i, ...change(i) } : i));
    setKept(key, { ...feed, items });
  }
}

/** After an unfriend, with dropFriendPage. Pages that may be on screen are changed, not dropped: they would flash. */
export function forgetFriend(userId) {
  const feed = getKept(FEED_KEY);
  if (feed) setKept(FEED_KEY, { ...feed, items: feed.items.filter((i) => i.user.id !== userId) });
  const friends = getKept(FRIENDS_KEY);
  if (friends) setKept(FRIENDS_KEY, { ...friends, friends: friends.friends.filter((f) => f.id !== userId) });
  const overview = getKept(CREW_KEY);
  if (overview?.crew) {
    const members = overview.crew.members.map((m) => (m.user.id === userId ? { ...m, is_friend: false } : m));
    setKept(CREW_KEY, { ...overview, crew: { ...overview.crew, members } });
  }
  dropKeptStartingWith(friendWorkoutKey(""));
}

export function dropFriendPage(userId) {
  dropKept(friendPageKey(userId));
  dropKept(friendFeedKey(userId));
  dropKept(friendLiftsKey(userId));
}

/** After a rename of one's own workout. */
export function keepName(workoutId, name) {
  changeFeedItem(workoutId, () => ({ name }));
  const workout = getKept(friendWorkoutKey(workoutId));
  if (workout) setKept(friendWorkoutKey(workoutId), { ...workout, name });
}

/** Reactions as the server just answered, so the Feed and the workout's page agree whichever is opened next. `me`: the viewer's username. */
export function keepReactions(workoutId, { kudos = [], reacted_by, ...counts }, me) {
  const faces = reacted_by && { reacted_by: facesFrom({ reacted_by }, me) };
  changeFeedItem(workoutId, () => ({ ...counts, ...faces }));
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

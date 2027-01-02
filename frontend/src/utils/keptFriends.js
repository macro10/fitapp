// The Feed, friends' pages and the opened friends' workouts as kept pages, and reactions and comments reaching all of them.
import { CREW_KEY } from "./crew";
import { dropKept, dropKeptStartingWith, getKept, keptKeysStartingWith, setKept } from "./keptPages";
import { facesFrom } from './reactions';

export const FRIENDS_KEY = "friends"; // { friends, incoming, outgoing }
export const BADGE_KEY = "social-badge"; // what waits and the news, as getSocialBadge
export const ACTIVITY_KEY = "activity"; // { requests, invitations, items }
export const FEED_KEY = "feed"; // { items, next, hasFriends, crewMoments, challengeMoments, pages }
export const STORIES_KEY = "stories"; // the friends row, as getStories
export const friendPageKey = (userId) => `friend-page:${userId}`; // { user, weeks, lifts, today }, or null: not available
export const friendFeedKey = (userId) => `friend-feed:${userId}`; // as the Feed, with their workouts only
export const friendLiftsKey = (userId) => `friend-lifts:${userId}`; // true: all the lifts you both do are shown
export const friendWorkoutKey = (id) => `friend-workout:${id}`; // the workout, or null: not available
export const commentsKey = (id) => `friend-workout:${id}:comments`; // oldest first, or null: not available

/** For what a notification can lead to, when that page is open already: it loads again. */
export function dropNotified() {
  [FRIENDS_KEY, CREW_KEY, ACTIVITY_KEY].forEach(dropKept);
  dropKeptStartingWith(friendWorkoutKey("")); // their comments too
}

/** Requests answered outside the Activity. `isAnswered(request)`. */
export function dropActivityRequests(isAnswered) {
  const activity = getKept(ACTIVITY_KEY); // without one too: an answer under way may still have it
  setKept(ACTIVITY_KEY, activity && { ...activity, requests: activity.requests.filter((r) => !isAnswered(r)) });
}

/** In the Feed, the stories and on the friend's page. `change`: the workout's Feed Item → the fields that are different now, or null. */
function changeFeedItem(workoutId, change) {
  for (const key of [FEED_KEY, ...keptKeysStartingWith(friendFeedKey(""))]) {
    const feed = getKept(key);
    const item = feed?.items.find((i) => i.workout_id === workoutId);
    const changed = item && change(item);
    if (!changed) continue;
    const items = feed.items.map((i) => (i.workout_id === workoutId ? { ...i, ...changed } : i));
    setKept(key, { ...feed, items });
  }
  const stories = getKept(STORIES_KEY);
  if (stories?.some((p) => p.items?.some((i) => i.workout_id === workoutId))) {
    setKept(STORIES_KEY, stories.map((p) => (
      { ...p, items: p.items?.map((i) => (i.workout_id === workoutId ? { ...i, ...change(i) } : i)) }
    )));
  }
}

/** After an unfriend, with dropFriendPage. Pages that may be on screen are changed, not dropped: they would flash. */
export function forgetFriend(userId) {
  const feed = getKept(FEED_KEY);
  if (feed) setKept(FEED_KEY, { ...feed, items: feed.items.filter((i) => i.user.id !== userId) });
  const stories = getKept(STORIES_KEY);
  if (stories) setKept(STORIES_KEY, stories.filter((p) => p.user.id !== userId));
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

/** Comments as just loaded: the Feed may be older. Not for an answer older than a send or delete (startCheck). */
export function keepLoadedComments(workoutId, comments) {
  if (!comments) return;
  const latest = comments[comments.length - 1] ?? null;
  changeFeedItem(workoutId, ({ comment_count: count, latest_comment: shown }) => {
    if (count === undefined) return null; // an older server
    const same = count === comments.length && shown?.created_at === latest?.created_at && shown?.text === latest?.text;
    return same ? null : { comment_count: comments.length, latest_comment: latest };
  });
}

/** A comment the server has taken. */
export function keepSentComment(workoutId, comment) {
  const comments = getKept(commentsKey(workoutId));
  if (comments) {
    keepComments(workoutId, comments.some((c) => c.id === comment.id) ? comments : [...comments, comment]);
  } else { // the others aren't loaded
    setKept(commentsKey(workoutId), comments); // an answer under way misses this one
    changeFeedItem(workoutId, (item) => ({ comment_count: (item.comment_count || 0) + 1, latest_comment: comment }));
  }
}

/** Its replies go with it. */
export function keepDeletedComment(workoutId, commentId) {
  const comments = getKept(commentsKey(workoutId));
  if (comments) keepComments(workoutId, comments.filter((c) => c.id !== commentId && c.parent_id !== commentId));
  else setKept(commentsKey(workoutId), comments); // an answer under way may still have it
}

/** `likes`: { like_count, liked_by_me } as the server just answered. */
export function keepCommentLikes(workoutId, commentId, likes) {
  const comments = getKept(commentsKey(workoutId));
  if (comments) setKept(commentsKey(workoutId), comments.map((c) => (c.id === commentId ? { ...c, ...likes } : c)));
}

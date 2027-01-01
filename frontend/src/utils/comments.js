import { relativeDay, ymd } from "./workoutWeeks";

export const MAX_COMMENT_LENGTH = 200; // as the server counts: code points of the trimmed text

export const commentLength = (text) => [...text.trim()].length;

/** When a comment was written: "Just now", "5 min ago", "3 h ago", "Yesterday", "Tuesday", "Nov 28". */
export function commentTime(createdAt, now = new Date()) {
  const written = new Date(createdAt);
  const minutes = Math.floor((now - written) / 60000);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return relativeDay(ymd(written), now);
}

/** A UUID; randomUUID is missing in older browsers and outside https. */
export const newClientId = () =>
  window.crypto?.randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/** The flat list as [{ comment, replies }], both oldest first. A reply without its comment stands by itself. */
export function commentThreads(comments) {
  const threads = new Map();
  const ids = new Set(comments.map((c) => c.id));
  comments.filter((c) => !ids.has(c.parent_id)).forEach((comment) => threads.set(comment.id, { comment, replies: [] }));
  comments.forEach((c) => threads.get(c.parent_id)?.replies.push(c));
  return [...threads.values()];
}

/** The comment that was answered isn't there any more. */
export const isCommentGone = (error) => error?.response?.data?.error?.code === "comment_gone";

/** What to say about a comment that wasn't sent. The server words what is wrong with it, or that it's too many. */
export function sendFailure(error) {
  const { status, data } = error?.response || {};
  const text = data?.error?.fields?.text;
  if (status === 400 && text) return [].concat(text)[0];
  if (status === 429 && data?.error?.message) return data.error.message;
  if (isCommentGone(error)) return "That comment is gone.";
  if (status === 404) return "This workout isn't available any more.";
  return "Couldn't send your comment. Try again.";
}

const TOP_BAR = 64; // the page's sticky header, and a little air
const AIR = 12;

/**
 * Scrolls so that `field` is above the keyboard with `latest` (the newest comment, if any) over it, as far as both
 * fit. Only the visual viewport knows about the keyboard.
 */
export function showAboveKeyboard(field, latest) {
  const viewport = window.visualViewport;
  const viewTop = viewport?.offsetTop ?? 0;
  const top = Math.max(viewTop, TOP_BAR);
  const bottom = viewTop + (viewport?.height ?? window.innerHeight) - AIR;
  const end = field.getBoundingClientRect().bottom;
  const start = Math.max((latest ?? field).getBoundingClientRect().top, end - (bottom - top));
  let by = 0;
  if (end > bottom) by = end - bottom;
  else if (start < top) by = start - top;
  if (by) window.scrollBy(0, by);
}

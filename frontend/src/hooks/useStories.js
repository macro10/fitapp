import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { getStories } from "../api";
import { useUsername } from "../contexts/AuthContext";
import { FEED_KEY, STORIES_KEY } from "../utils/keptFriends";
import { keptDrops, subscribeKept } from "../utils/keptPages";
import { readSeenStories, writeSeenStories } from "../utils/seenStories";
import { useKeptData } from "./useKeptData";

const rank = (p) => (p.is_self ? 0 : p.unseen ? 1 : p.fresh ? 2 : 3);

/**
 * The friends row: `people` as getStories gives them, plus `fresh` (has a story) and `unseen` (not seen on this
 * device). You first, then unseen, seen and the others. The order is set once per visit, by its first answer from the
 * server, so nobody moves under the finger: someone new after that comes last until the next visit. While a story is open
 * (`viewing`) or the row is touched (`hold(true)`) it waits. `markSeen(userId, latestId)`: with the person's `latest_id`.
 */
export function useStories({ viewing = false } = {}) {
  const username = useUsername();
  const feedDrops = useSyncExternalStore(subscribeKept, () => keptDrops(FEED_KEY));
  const answer = useRef(null);
  const fetchStories = async () => {
    answer.current = await getStories();
    return answer.current;
  };
  const { data, status, reload } = useKeptData(STORIES_KEY, fetchStories, { when: feedDrops + 1 });
  const [seen, setSeen] = useState(() => readSeenStories(username));
  const newestSeen = useRef(seen); // for two marks in a row
  const [seenBefore] = useState(seen); // orders the row, so that what is seen in this visit moves nobody
  const [held, hold] = useState(false);
  const order = useRef([]);
  const answered = useRef(false);
  const settled = useRef(false);

  const people = (data ?? []).map((p) => {
    const fresh = p.latest_id != null;
    return { ...p, fresh, unseen: fresh && p.latest_id > (seen[p.user.id] ?? 0) };
  });
  if (data && data === answer.current) answered.current = true; // until then `data` is what was kept
  if (answered.current && !settled.current && !viewing && !held) {
    settled.current = true;
    order.current = [];
  }
  const before = (p) => rank({ ...p, unseen: p.fresh && p.latest_id > (seenBefore[p.user.id] ?? 0) });
  const added = people.filter((p) => !order.current.includes(p.user.id)).sort((a, b) => before(a) - before(b));
  if (added.length) order.current = [...order.current, ...added.map((p) => p.user.id)];
  const place = (p) => order.current.indexOf(p.user.id);
  people.sort((a, b) => place(a) - place(b));

  const markSeen = useCallback((userId, latestId) => {
    const all = { ...newestSeen.current, [userId]: Math.max(latestId, newestSeen.current[userId] ?? 0) };
    const listed = data && new Set(data.map((p) => String(p.user.id)));
    const next = listed ? Object.fromEntries(Object.entries(all).filter(([id]) => listed.has(id))) : all;
    newestSeen.current = next;
    setSeen(next);
    writeSeenStories(username, next);
  }, [data, username]);

  return { people, status, reload, markSeen, hold };
}

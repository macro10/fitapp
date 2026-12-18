import { useState } from "react";
import { getKept } from "../utils/keptPages";
import { useKeptData } from "./useKeptData";

/** Adds a page to the Feed. A workout saved meanwhile shifts pages: skip items already shown. */
function addPage(feed, { results, next, has_friends, crew_moments, challenge_moments }) {
  const seen = new Set(feed.items.map((i) => i.workout_id));
  return {
    items: [...feed.items, ...results.filter((i) => !seen.has(i.workout_id))],
    next,
    hasFriends: has_friends,
    crewMoments: crew_moments ?? feed.crewMoments ?? [], // only the first page has these two
    challengeMoments: challenge_moments ?? feed.challengeMoments ?? [],
    pages: feed.pages + 1,
  };
}

/** As many pages as were loaded before; one after the other, since there may be fewer by now. */
async function loadPages(key, getPage) {
  const wanted = getKept(key)?.pages ?? 1;
  let feed = addPage({ items: [], pages: 0 }, await getPage(1));
  while (feed.next && feed.pages < wanted) feed = addPage(feed, await getPage(feed.next));
  return feed;
}

/** The Feed, or one friend's part of it, kept under `key`. `getPage(n)` answers as getFeed; `more` is for LoadMore. */
export function useFeed(key, getPage) {
  const { data: feed, status, error, reload, setData } = useKeptData(key, () => loadPages(key, getPage));
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const page = await getPage(feed.next);
      setData((shown) => addPage(shown, page));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return { feed, status, error, reload, more: { next: feed?.next, loading, failed, load } };
}

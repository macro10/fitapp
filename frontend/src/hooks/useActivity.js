import { useEffect, useRef } from "react";
import { getSocialActivity } from "../api";
import { ACTIVITY_KEY, FRIENDS_KEY } from "../utils/keptFriends";
import { getKept, setKept, startCheck } from "../utils/keptPages";
import { useKeptData } from "./useKeptData";
import { keepWaitingCount, markNewsSeen } from "./useSocialBadge";

export const activityItemKey = (item) => (
  item.kind === "reaction" ? `reaction:${item.workout?.id}` : `comment:${item.comment_id}`
);

/**
 * The Activity, for as long as it is on screen. Once it has loaded, its news is marked as seen; what was new
 * stays marked until it is closed, also when it loads again.
 */
export function useActivity() {
  const onScreen = useRef(false);
  const news = useRef(new Set());

  const { data, status, error, reload, setData } = useKeptData(ACTIVITY_KEY, async () => {
    const isNewest = startCheck(ACTIVITY_KEY);
    const activity = await getSocialActivity();
    if (!isNewest()) return activity; // won't be shown
    keepWaitingCount(activity);
    if (!onScreen.current) return activity;
    markNewsSeen(activity.as_of);
    activity.items.filter((i) => i.new).forEach((i) => news.current.add(activityItemKey(i)));
    return { ...activity, items: activity.items.map((i) => ({ ...i, new: news.current.has(activityItemKey(i)) })) };
  });

  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
      const kept = getKept(ACTIVITY_KEY);
      if (kept) setKept(ACTIVITY_KEY, { ...kept, items: kept.items.map((i) => ({ ...i, new: false })) });
    };
  }, []);

  /** An answered one goes at once, then the list is loaded again. */
  const removeRequest = (id) => {
    setData((shown) => shown && { ...shown, requests: shown.requests.filter((r) => r.id !== id) });
    const friends = getKept(FRIENDS_KEY);
    if (friends) setKept(FRIENDS_KEY, { ...friends, incoming: friends.incoming.filter((r) => r.id !== id) });
    reload();
  };
  const removeInvitation = (crewId) => {
    setData((shown) => shown && { ...shown, invitations: shown.invitations.filter((i) => i.crew.id !== crewId) });
    reload();
  };

  return { data, status, error, reload, removeRequest, removeInvitation };
}

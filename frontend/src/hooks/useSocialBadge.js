import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getSocialBadge, markSocialSeen } from "../api";
import { FRIENDS_TAB_PATH } from "../constants/tabs";
import { CREW_KEY } from "../utils/crew";
import { FRIENDS_KEY, REQUEST_COUNT_KEY } from "../utils/keptFriends";
import { getKept, startAnswer, subscribeKept } from "../utils/keptPages";

const shownInvitations = () => getKept(CREW_KEY)?.invitations.length;
const shownRequests = () => getKept(FRIENDS_KEY)?.incoming.length;

/** Calls `onChange` when a count on the page goes from one number to another (not when it is first loaded). */
function useCountChange(shownCount, onChange) {
  const count = useSyncExternalStore(subscribeKept, shownCount);
  const counted = useRef(count);
  useEffect(() => {
    const before = counted.current;
    counted.current = count;
    if (before !== undefined && count !== undefined && before !== count) onChange();
  }, [count, onChange]);
}

/**
 * Friends tab badge count: incoming Friend Requests + Crew invitations + Kudos and comments received since the tab was last opened.
 * Refreshed on route change and app focus; while on the Friends tab, it marks those two seen first
 * (their part clears at once, requests and invitations keep counting until handled). Failures keep the last count.
 * The number of Friend Requests is kept for the Feed, which shows them.
 */
export function useSocialBadge(pathname) {
  const [badge, setBadge] = useState({ incoming_requests: 0, new_kudos: 0, new_comments: 0, crew_invitations: 0 });
  const onTab = pathname === FRIENDS_TAB_PATH;
  const latest = useRef(0);
  const pendingSeen = useRef(null);

  const refresh = useCallback(async () => {
    const call = ++latest.current;
    const keepRequestCount = startAnswer(REQUEST_COUNT_KEY);
    if (getKept(REQUEST_COUNT_KEY) === undefined) keepRequestCount(null);
    try {
      if (onTab) {
        let previous;
        setBadge((b) => {
          previous = { new_kudos: b.new_kudos, new_comments: b.new_comments };
          return { ...b, new_kudos: 0, new_comments: 0 };
        });
        const seen = markSocialSeen();
        pendingSeen.current = seen.catch(() => {});
        try {
          await seen;
        } catch (e) {
          if (call === latest.current) setBadge((b) => ({ ...b, ...previous }));
          throw e;
        }
      } else if (pendingSeen.current) {
        // a seen POST still in flight: a badge read before it lands would bring what was cleared back
        await pendingSeen.current;
      }
      const data = await getSocialBadge();
      if (call === latest.current) {
        setBadge(data);
        keepRequestCount(data.incoming_requests || 0);
      }
    } catch {
      // keep the last count; the next route change / focus retries
      if (call === latest.current && getKept(REQUEST_COUNT_KEY) === null) keepRequestCount(0);
    }
  }, [onTab]);

  useEffect(() => {
    refresh();
  }, [pathname, refresh]);

  // One answered (or new) on the Friends tab itself: no route change to refresh on
  useCountChange(shownInvitations, refresh);
  useCountChange(shownRequests, refresh);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return (
    (badge.incoming_requests || 0) + (badge.crew_invitations || 0) + (badge.new_kudos || 0) + (badge.new_comments || 0)
  );
}

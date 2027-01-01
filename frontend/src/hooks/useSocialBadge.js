import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { getSocialBadge, markSocialSeen } from "../api";
import { CREW_KEY } from "../utils/crew";
import { ACTIVITY_KEY, BADGE_KEY, FRIENDS_KEY } from "../utils/keptFriends";
import { getKept, keptSince, setKept, startAnswer, subscribeKept } from "../utils/keptPages";

const shownInvitations = () => getKept(CREW_KEY)?.invitations.length;
const shownRequests = () => getKept(FRIENDS_KEY)?.incoming.length;
const shownActivity = () => {
  const activity = getKept(ACTIVITY_KEY);
  return activity && activity.requests.length + activity.invitations.length;
};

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

const badgeCount = () => {
  const badge = getKept(BADGE_KEY);
  return (badge?.incoming_requests || 0) + (badge?.crew_invitations || 0) + (badge?.new_kudos || 0) + (badge?.new_comments || 0);
};

/** The count as last asked for by useSocialBadge: the bell shows the same as the tab. */
export const useNewsCount = () => useSyncExternalStore(subscribeKept, badgeCount);

/** What waits for an answer as the Activity just loaded it: the badge may be older. Also outdates a count under way. */
export function keepWaitingCount({ requests, invitations }) {
  setKept(BADGE_KEY, (badge) => ({ ...badge, incoming_requests: requests.length, crew_invitations: invitations.length }));
}

/** The Activity is on screen: its news stops counting, up to `asOf`, when it was made. Requests and invitations count until answered. If it fails, all of it still counts. */
export async function markNewsSeen(asOf) {
  const since = keptSince();
  try {
    await markSocialSeen(asOf);
  } catch {
    return;
  }
  if (since !== keptSince()) return; // logged out meanwhile
  const badge = getKept(BADGE_KEY);
  setKept(BADGE_KEY, badge && { ...badge, new_kudos: 0, new_comments: 0 }); // also without one: a count under way is too old
}

/**
 * Friends tab badge count: incoming Friend Requests + Crew invitations + Kudos and comments received since the Activity was last opened.
 * Refreshed on route change and app focus. Failures keep the last count.
 */
export function useSocialBadge(pathname) {
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const call = ++latest.current;
    const keep = startAnswer(BADGE_KEY);
    const since = keptSince();
    try {
      const badge = await getSocialBadge();
      if (call !== latest.current) return;
      if (!keep(badge) && since === keptSince()) await refresh(); // seen meanwhile
    } catch {
      // keep the last count; the next route change / focus retries
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [pathname, refresh]);

  // One answered (or new) on the Friends tab itself: no route change to refresh on
  useCountChange(shownInvitations, refresh);
  useCountChange(shownRequests, refresh);
  useCountChange(shownActivity, refresh);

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

  return useNewsCount();
}

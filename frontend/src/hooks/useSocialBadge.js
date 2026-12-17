import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getSocialBadge, markSocialSeen } from "../api";
import { FRIENDS_TAB_PATH } from "../constants/tabs";
import { CREW_KEY } from "../utils/crew";
import { getKept, subscribeKept } from "../utils/keptPages";

const shownInvitations = () => getKept(CREW_KEY)?.invitations.length;

/**
 * Friends tab badge count: incoming Friend Requests + Crew invitations + Kudos received since the tab was last opened.
 * Refreshed on route change and app focus; while on the Friends tab, it marks Kudos seen first
 * (the Kudos part clears at once, requests and invitations keep counting until handled). Failures keep the last count.
 */
export function useSocialBadge(pathname) {
  const [badge, setBadge] = useState({ incoming_requests: 0, new_kudos: 0, crew_invitations: 0 });
  const onTab = pathname === FRIENDS_TAB_PATH;
  const latest = useRef(0);
  const pendingSeen = useRef(null);

  const refresh = useCallback(async () => {
    const call = ++latest.current;
    try {
      if (onTab) {
        let previous;
        setBadge((b) => {
          previous = b.new_kudos;
          return { ...b, new_kudos: 0 };
        });
        const seen = markSocialSeen();
        pendingSeen.current = seen.catch(() => {});
        try {
          await seen;
        } catch (e) {
          if (call === latest.current) setBadge((b) => ({ ...b, new_kudos: previous ?? b.new_kudos }));
          throw e;
        }
      } else if (pendingSeen.current) {
        // a seen POST still in flight: a badge read before it lands would bring cleared Kudos back
        await pendingSeen.current;
      }
      const data = await getSocialBadge();
      if (call === latest.current) setBadge(data);
    } catch {
      // keep the last count; the next route change / focus retries
    }
  }, [onTab]);

  useEffect(() => {
    refresh();
  }, [pathname, refresh]);

  // An invitation answered (or new) on the Friends tab itself: no route change to refresh on
  const invitations = useSyncExternalStore(subscribeKept, shownInvitations);
  const countedInvitations = useRef(invitations);
  useEffect(() => {
    const before = countedInvitations.current;
    countedInvitations.current = invitations;
    if (before !== undefined && invitations !== undefined && before !== invitations) refresh();
  }, [invitations, refresh]);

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

  return (badge.incoming_requests || 0) + (badge.crew_invitations || 0) + (badge.new_kudos || 0);
}

import { useEffect, useState } from "react";
import { getRecapCard } from "../api";
import { toDateKey } from "../utils/bodyWeight";
import { RECAP_CARD_KEY } from "../utils/keptWorkouts";
import { useKeptData } from "./useKeptData";

const CARD_WAIT_MS = 1500;

/** The Monday of the week the card is about: on a Sunday the running week, on a Monday the last one; else null. */
export function recapCardWeek(today = new Date()) {
  const daysBack = { 0: 6, 1: 7 }[today.getDay()];
  return daysBack ? toDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysBack)) : null;
}

/**
 * The recap card above Home's list. It would push the list down, so on a Sunday or Monday the list waits for it, but
 * not for long, and not at all when it is there as Home opens. What Home shows first stays for this visit: a card that
 * comes after the list waits for the next one, and one that is there only goes when it is put away.
 * `hasList`: there are workouts to show. Returns { card: what to show now, waiting, reload, remove }.
 */
export function useRecapCard(hasList) {
  const week = recapCardWeek();
  const { data, status, reload, setData } = useKeptData(
    RECAP_CARD_KEY, () => getRecapCard(toDateKey()), { refreshOnVisible: Boolean(week), when: Boolean(week) });
  const current = data && data.starts_on === week ? data : null; // else kept from another week
  const [shown, setShown] = useState(hasList ? current : undefined); // undefined: the list hasn't shown yet
  const [waitedOut, setWaitedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaitedOut(true), CARD_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const waiting = shown === undefined && Boolean(week) && status === "loading" && !waitedOut;
  // While rendering, so that the list and its card come in the same frame
  if (shown === undefined && hasList && !waiting) setShown(current);
  const remove = () => {
    setData(null);
    setShown(null);
  };
  return { card: (shown && (current ?? shown)) || null, waiting, reload, remove };
}

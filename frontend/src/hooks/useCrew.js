import { useCallback, useRef } from "react";
import { getCrew } from "../api";
import { toDateKey } from "../utils/bodyWeight";
import { CREW_KEY } from "../utils/crew";
import { useKeptData } from "./useKeptData";

/**
 * The user's Crew and invitations (`data`: the overview + `today`), as useKeptData gives them, plus
 * `change(request)`: runs `request(today)` and shows the overview it answers. Changes go one after the other,
 * so that the last answer has them all. Throws what the request throws.
 */
export function useCrew() {
  const { data, status, reload, setData } = useKeptData(CREW_KEY, async () => {
    const today = toDateKey();
    return { ...(await getCrew(today)), today };
  }, { refreshOnVisible: true });

  const last = useRef(Promise.resolve());
  const change = useCallback((request) => {
    const run = last.current.then(async () => {
      const today = toDateKey();
      setData({ ...(await request(today)), today });
    });
    last.current = run.catch(() => {});
    return run;
  }, [setData]);

  return { data, status, reload, setData, change };
}

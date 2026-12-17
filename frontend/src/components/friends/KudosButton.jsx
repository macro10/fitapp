import { useEffect, useRef, useState } from "react";
import { ThumbsUp } from "lucide-react";
import { setKudos } from "../../api";
import { cn } from "../../lib/utils";
import { keepKudos } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";

export const kudosLabel = (n) => `${n} Kudos`;

/**
 * Kudos state for one workout `{ kudos_count, kudoed_by_me, kudos? }`: optimistic toggle, the server's answer wins.
 * When all taps have settled it shows the last state the server confirmed (never an optimistic guess), so
 * failures roll back correctly whatever order the answers arrive in.
 * Every server answer (incl. the `kudos` who-gave list) also goes to the kept Feed and workout page.
 */
export function useKudos(workoutId, initial) {
  const fromProps = { count: initial.kudos_count || 0, mine: !!initial.kudoed_by_me };
  const [state, setState] = useState(fromProps);
  const [error, setError] = useState(false);
  const confirmed = useRef(fromProps);
  const pending = useRef(0);
  const inFlight = useRef(0);

  useEffect(() => {
    const next = { count: initial.kudos_count || 0, mine: !!initial.kudoed_by_me };
    confirmed.current = next;
    if (inFlight.current === 0) setState(next); // else the tap under way stays on screen
  }, [workoutId, initial.kudos_count, initial.kudoed_by_me]);

  const toggle = async () => {
    const give = !state.mine;
    const reqId = ++pending.current;
    inFlight.current += 1;
    setError(false);
    setState({ count: Math.max(0, state.count + (give ? 1 : -1)), mine: give });
    const since = keptSince();
    let failed = false;
    try {
      const data = await setKudos(workoutId, give);
      confirmed.current = { count: data.kudos_count, mine: data.kudoed_by_me };
      if (since === keptSince()) keepKudos(workoutId, data); // else logged out meanwhile
    } catch {
      failed = true;
    }
    inFlight.current -= 1;
    if (failed && reqId === pending.current) setError(true);
    // once nothing is in flight (answers may arrive in any order), show what the server last confirmed
    if (inFlight.current === 0) setState(confirmed.current);
  };

  return { ...state, error, toggle };
}

/** Kudos count for the owner's own workout: no button (no Kudos on your own). */
export function KudosCount({ count, className }) {
  if (!count) return null;
  return (
    <span data-testid="kudos-count" className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground num", className)}>
      <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
      {kudosLabel(count)}
    </span>
  );
}

/** One-tap Kudos toggle on a friend's workout, with its count once there is one. */
export function KudosButton({ kudos, className }) {
  const { count, mine, error, toggle } = kudos;
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={mine}
        aria-label={`${mine ? "Take back Kudos" : "Give Kudos"}${count > 0 ? ` (${kudosLabel(count)})` : ""}`}
        className={cn(
          "inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          mine ? "text-primary" : "text-muted-foreground hover:text-foreground"
        )}
      >
        <ThumbsUp className={cn("h-4 w-4", mine && "fill-current")} aria-hidden="true" />
        {count > 0 && <span data-testid="kudos-count" className="num">{count}</span>}
      </button>
      {error && <span role="alert" className="text-xs text-muted-foreground">Couldn't update Kudos</span>}
    </span>
  );
}

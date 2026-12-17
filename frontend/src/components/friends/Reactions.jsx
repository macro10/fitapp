// Reactions to a workout: Kudos, Strong or Fire, one per person. Buttons on a friend's workout, counts on your own.
import { useEffect, useRef, useState } from "react";
import { Dumbbell, Flame, ThumbsUp } from "lucide-react";
import { setReaction } from "../../api";
import { cn } from "../../lib/utils";
import { keepReactions } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";

const REACTIONS = [
  { kind: "kudos", name: "Kudos", Icon: ThumbsUp },
  { kind: "strong", name: "Strong", Icon: Dumbbell },
  { kind: "fire", name: "Fire", Icon: Flame },
];

/** A server answer as { counts: { kind: n }, mine: kind | null }; an older server only knows Kudos. */
function readReactions({ reactions, my_reaction, kudos_count, kudoed_by_me }) {
  if (reactions) return { counts: reactions, mine: my_reaction };
  return { counts: { kudos: kudos_count || 0 }, mine: kudoed_by_me ? "kudos" : null };
}

/** The state after the viewer's reaction becomes `next` (null: taken back). */
function withMine({ counts, mine }, next) {
  const changed = { ...counts };
  if (mine) changed[mine] = Math.max(0, (changed[mine] || 0) - 1);
  if (next) changed[next] = (changed[next] || 0) + 1;
  return { counts: changed, mine: next };
}

/**
 * The reactions of one workout, from a Feed Item or the whole workout. A tap shows at once; taps are sent one
 * by one, so the server ends with the last one, and once all are answered its last answer is shown.
 * Every answer also goes to the kept Feed and workout page.
 */
export function useReactions(workoutId, workout) {
  const fromServer = JSON.stringify(readReactions(workout)); // text: an equal answer is no change
  const [state, setState] = useState(() => JSON.parse(fromServer));
  const [error, setError] = useState(false);
  const confirmed = useRef(state);
  const unanswered = useRef(0);
  const lastTap = useRef(Promise.resolve());

  useEffect(() => {
    confirmed.current = JSON.parse(fromServer);
    if (unanswered.current === 0) setState(confirmed.current); // else the tap under way stays on screen
  }, [workoutId, fromServer]);

  const send = async (kind, since) => {
    let failed = false;
    try {
      const answer = await setReaction(workoutId, kind);
      confirmed.current = readReactions(answer);
      if (since === keptSince()) keepReactions(workoutId, answer); // else logged out meanwhile
    } catch {
      failed = true;
    }
    unanswered.current -= 1;
    if (unanswered.current > 0) return;
    setError(failed);
    setState(confirmed.current);
  };

  const tap = (kind) => {
    const next = state.mine === kind ? null : kind;
    const since = keptSince();
    unanswered.current += 1;
    setError(false);
    setState(withMine(state, next));
    lastTap.current = lastTap.current.then(() => {
      if (since === keptSince()) return send(next, since); // never as the next user
      unanswered.current -= 1;
    });
  };

  return { ...state, error, tap };
}

/** The three reactions on a friend's workout; tapping the viewer's own takes it back. */
export function ReactionButtons({ reactions, className }) {
  const { counts, mine, error, tap } = reactions;
  return (
    <div className={cn("flex flex-wrap items-center", className)}>
      <div role="group" aria-label="Your reaction" className="flex flex-wrap">
        {REACTIONS.map(({ kind, name, Icon }) => (
          <button
            key={kind}
            type="button"
            onClick={() => tap(kind)}
            aria-pressed={mine === kind}
            aria-label={counts[kind] > 0 ? `${name}, ${counts[kind]}` : name}
            className={cn(
              "inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              mine === kind ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={mine === kind ? 2.75 : 2} aria-hidden="true" />
            {counts[kind] > 0 && <span className="num">{counts[kind]}</span>}
          </button>
        ))}
      </div>
      {error && <span role="alert" className="order-last px-2 text-xs text-muted-foreground">Couldn't update your reaction</span>}
    </div>
  );
}

/** The counts on the viewer's own workout, where there is nothing to tap; nothing without a reaction. */
export function ReactionCounts({ workout, className }) {
  const { counts } = readReactions(workout);
  const given = REACTIONS.filter(({ kind }) => counts[kind] > 0);
  if (given.length === 0) return null;
  return (
    <div data-testid="reaction-counts" className={cn("flex gap-3 text-xs text-muted-foreground num", className)}>
      {given.map(({ kind, name, Icon }) => (
        <span key={kind} className="inline-flex items-center gap-1">
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {counts[kind]}
          <span className="sr-only"> {name} </span>
        </span>
      ))}
    </div>
  );
}

/** One person's reaction in a list of who reacted. */
export function ReactionIcon({ kind }) {
  const { name, Icon } = REACTIONS.find((r) => r.kind === kind) || REACTIONS[0];
  return (
    <span className="ml-auto shrink-0 text-muted-foreground">
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span className="sr-only">{name}</span>
    </span>
  );
}

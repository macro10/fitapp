// Reactions to a workout: Nice (kind `kudos`), Strong or Fire, one per person. A button on a friend's workout, counts on your own.
import { useEffect, useRef, useState } from "react";
import { ChevronUp, Dumbbell, Flame, ThumbsUp } from "lucide-react";
import { setReaction } from "../../api";
import { useUsername } from "../../contexts/AuthContext";
import { useHold } from "../../hooks/useHold";
import { cn } from "../../lib/utils";
import { keepReactions } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";
import { facesFrom, whoseWorkout } from "../../utils/reactions";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "../ui/popover";

export const REACTIONS = [
  { kind: "kudos", name: "Nice", Icon: ThumbsUp },
  { kind: "strong", name: "Strong", Icon: Dumbbell },
  { kind: "fire", name: "Fire", Icon: Flame },
];

/**
 * A Feed Item or a whole workout as { counts: { kind: n }, mine: kind | null, total, others: [{ user, kind }] }; of a Feed
 * Item, `others` are up to three without the viewer. An older server only knows Kudos.
 */
function readReactions({ reactions, my_reaction, kudos_count, kudoed_by_me, reacted_by }) {
  const people = { total: kudos_count || 0, others: reacted_by || [] };
  if (reactions) return { counts: reactions, mine: my_reaction, ...people };
  return { counts: { kudos: kudos_count || 0 }, mine: kudoed_by_me ? "kudos" : null, ...people };
}

/** The state after the viewer's reaction becomes `next` (null: taken back). */
function withMine({ counts, mine, total, others }, next) {
  const changed = { ...counts };
  if (mine) changed[mine] = Math.max(0, (changed[mine] || 0) - 1);
  if (next) changed[next] = (changed[next] || 0) + 1;
  return { counts: changed, mine: next, others, total: Math.max(0, total - (mine ? 1 : 0) + (next ? 1 : 0)) };
}

/**
 * The reactions of one workout, from a Feed Item or the whole workout. A tap shows at once; taps are sent one
 * by one, so the server ends with the last one, and once all are answered its last answer is shown.
 * Every answer also goes to the kept Feed, stories and workout page. `onGone(workoutId)`: the workout is not there any more.
 */
export function useReactions(workoutId, workout, { onGone } = {}) {
  const username = useUsername();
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
    let gone = false;
    try {
      const answer = await setReaction(workoutId, kind);
      confirmed.current = readReactions({ ...answer, reacted_by: facesFrom(answer, username) });
      if (since === keptSince()) keepReactions(workoutId, answer, username); // else logged out meanwhile
    } catch (reason) {
      failed = true;
      gone = reason?.response?.status === 404;
    }
    unanswered.current -= 1;
    if (unanswered.current > 0) return;
    setError(failed);
    setState(confirmed.current);
    if (gone) onGone?.(workoutId);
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

const QUIET_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/**
 * The reaction to a friend's workout. A tap gives Fire or takes back whichever the viewer gave; holding opens a tray with
 * all three. So does a second control, shown when it has the focus, for who can't hold. `compact`: the icon alone.
 */
export function ReactionButton({ reactions, workout, compact = false }) {
  const { mine, error, tap } = reactions;
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const openedByHold = useRef(false);
  const hold = useHold({
    onTap: () => (open ? setOpen(false) : tap(mine || "fire")),
    onHold: () => {
      openedByHold.current = true;
      setOpen(true);
    },
  });
  const given = REACTIONS.find(({ kind }) => kind === mine);
  const Icon = given ? given.Icon : Flame;
  const whose = whoseWorkout(workout);

  return (
    <>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) openedByHold.current = false;
          setOpen(next);
        }}
      >
        <PopoverAnchor asChild>
          <div className="relative flex shrink-0">
            <button
              ref={button}
              type="button"
              {...hold}
              aria-pressed={!!given}
              aria-label={given ? `${given.name}, your reaction to ${whose}` : `React to ${whose}`}
              style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
              className={cn(
                "inline-flex touch-manipulation select-none items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-colors",
                compact ? "h-[48px] w-[48px]" : "h-12 min-w-[44px] px-3",
                given ? "text-primary" : "text-muted-foreground hover:text-foreground",
                QUIET_FOCUS
              )}
            >
              <Icon className={cn(compact ? "h-[24px] w-[24px]" : "h-6 w-6", given && "fill-current")} aria-hidden="true" />
              {!compact && <span>{given ? given.name : "React"}</span>}
            </button>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Choose a reaction"
                className={cn(
                  "sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-0.5 focus-visible:z-10 focus-visible:flex focus-visible:h-11 focus-visible:w-11 focus-visible:items-center focus-visible:justify-center focus-visible:rounded-full focus-visible:bg-popover",
                  compact ? "focus-visible:right-full" : "focus-visible:left-full",
                  QUIET_FOCUS
                )}
              >
                <ChevronUp className="h-5 w-5" aria-hidden="true" />
              </button>
            </PopoverTrigger>
          </div>
        </PopoverAnchor>
        <PopoverContent
          side="top" align={compact ? "end" : "start"} collisionPadding={8} aria-label="Choose a reaction"
          className="flex max-h-[var(--radix-popover-content-available-height)] w-auto max-w-[calc(100vw-16px)] flex-wrap overflow-y-auto rounded-3xl p-[min(0.25rem,1.25vw)] motion-reduce:!animate-none"
          onOpenAutoFocus={(event) => {
            const current = event.currentTarget.querySelector('[aria-pressed="true"]');
            if (!current) return; // the first one
            event.preventDefault();
            current.focus({ preventScroll: true });
          }}
          onInteractOutside={(event) => {
            if (button.current?.contains(event.target)) event.preventDefault(); // the end of the hold, or a tap that closes it
          }}
          onCloseAutoFocus={(event) => {
            if (!openedByHold.current) return; // back to the second control
            event.preventDefault();
            if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
          }}
        >
          {REACTIONS.map(({ kind, name, Icon: KindIcon }) => (
            <button
              key={kind}
              type="button"
              aria-pressed={mine === kind}
              onClick={() => {
                tap(kind);
                setOpen(false);
              }}
              className={cn(
                "inline-flex h-[min(3rem,15vw)] min-h-[44px] min-w-[44px] select-none items-center justify-center gap-[min(0.375rem,1.875vw)] rounded-full px-[min(0.75rem,3.75vw)] text-[length:min(0.875rem,5vw)] font-semibold leading-[1.43]",
                mine === kind && "bg-primary/10 text-primary",
                QUIET_FOCUS
              )}
            >
              <KindIcon className={cn("h-[min(1.25rem,6.25vw)] w-[min(1.25rem,6.25vw)] shrink-0", mine === kind && "fill-current")} aria-hidden="true" />
              {name}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      {error && <span role="alert" className="order-last basis-full px-4 pb-2 text-xs text-muted-foreground">Couldn't update your reaction</span>}
    </>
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

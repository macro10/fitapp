// "Next time" card of the exercise detail page: the target that follows from the last session (utils/nextTime.js),
// where its top set sits in the Rep Range as a bar, and that session's sets as pills.
// A Link Card to that workout (ADR 0010). Renders nothing without a countable set.
import { Fragment } from "react";
import { LinkCard } from "../ui/link-card";
import { formatShortDate } from "../../utils/formatDate";
import { glueUnits } from "../../utils/sessionHistory";
import { lastSession, lastSets, nextTime, nextTimeTarget, repBar } from "../../utils/nextTime";

const STEP = {
  filled: "bg-primary",
  target: "bg-card ring-2 ring-inset ring-primary",
  empty: "bg-muted",
};

/** `sessions`: the history endpoint's, newest first. Sets and target read in the unit the session was entered in. */
export function NextTimeCard({ sessions, exercise }) {
  const rows = lastSession(sessions);
  const target = nextTime(rows, exercise);
  if (!target || rows[0].workout_id == null) return null;
  const last = rows[0];
  const goal = glueUnits(nextTimeTarget(target));
  // "6 ×" / "BW +" / "30 lb": the pieces the target may wrap between
  const pieces = nextTimeTarget(target).replace(/([×+]) /g, "$1\n").split("\n").map(glueUnits);
  const day = formatShortDate(last.workout_day);
  const bar = repBar(target);
  const { weight, pills } = lastSets(rows, target);
  const when = [day, weight && glueUnits(weight)].filter(Boolean).join(" · ");
  return (
    <section className="mt-4" aria-label="Next time" data-testid="next-time">
      <LinkCard
        to={`/workouts/${last.workout_id}`}
        titleAs="h2"
        aria-label={`Next time: ${goal}. Last session${day ? ` ${day}` : ""}`}
        title={(
          <>
            <span className="block text-[0.8125rem] font-normal text-muted-foreground">Next time</span>
            {/* A value and its unit never break: the line wraps between the two pieces and the size stops at the screen width (vw). */}
            <span className="mt-1 block text-[min(1.75rem,7.5vw)] font-bold leading-tight tabular-nums">
              {pieces.map((piece, i) => (
                <Fragment key={piece}>
                  {i > 0 && " "}
                  <span className="whitespace-nowrap" data-testid={i === pieces.length - 1 ? "next-time-value" : undefined}>{piece}</span>
                </Fragment>
              ))}
            </span>
          </>
        )}
      >
        <div className="mt-3" role="img" aria-label={bar.label} data-testid="rep-bar">
          <div className="grid grid-cols-7 gap-1">
            {bar.steps.map((step) => (
              <span key={step.reps} data-step={step.state} className={`h-2 rounded-full ${STEP[step.state]}`} />
            ))}
          </div>
          {/* The end label gets its own line once the card is too narrow for both (large text). */}
          <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
            <span className="whitespace-nowrap">{bar.start}</span>
            <span className="min-w-0 flex-1 basis-[8rem] text-right">{bar.end}</span>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.8125rem] tabular-nums">
          {when && <span className="mr-1 text-muted-foreground">{when}</span>}
          <ul className="contents" aria-label="Sets last time">
            {pills.map((pill, i) => (
              // a pill wider than the card (large text) breaks before or after the "@", never inside a value (glueUnits)
              // eslint-disable-next-line react/no-array-index-key
              <li key={i} data-testid="set-pill" className="min-w-[30px] rounded-lg bg-muted px-2 py-1 text-center text-sm font-semibold">
                {pill.reps}{pill.weight ? ` @ ${glueUnits(pill.weight)}` : ""}
              </li>
            ))}
          </ul>
        </div>
      </LinkCard>
    </section>
  );
}

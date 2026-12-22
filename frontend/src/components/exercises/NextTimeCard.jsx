// "Next time" card of the exercise detail page: the last session's sets and the target that follows from them
// (utils/nextTime.js). A Link Card to that workout (ADR 0010). Renders nothing without a countable set.
import { Fragment } from "react";
import { LinkCard } from "../ui/link-card";
import { formatShortDate } from "../../utils/formatDate";
import { formatSetsByWeight, glueUnits } from "../../utils/sessionHistory";
import { lastSession, nextTime, nextTimeNote, nextTimeTarget } from "../../utils/nextTime";
import { normalizeUnit } from "../../utils/weight";

/** `sessions`: the history endpoint's, newest first. Sets and target read in the unit the session was entered in. */
export function NextTimeCard({ sessions, exercise }) {
  const rows = lastSession(sessions);
  const target = nextTime(rows, exercise);
  if (!target || rows[0].workout_id == null) return null;
  const last = rows[0];
  const goal = glueUnits(nextTimeTarget(target));
  // "Try 6 ×" / "BW +" / "30 lb": the pieces the target may wrap between
  const pieces = nextTimeTarget(target).replace(/([×+]) /g, "$1\n").split("\n").map(glueUnits);
  const day = formatShortDate(last.workout_day);
  const sets = rows.map((row) => formatSetsByWeight(row, normalizeUnit(row.weight_unit), exercise)).filter(Boolean);
  return (
    <section className="mt-4" aria-label="Next time" data-testid="next-time">
      <LinkCard
        to={`/workouts/${last.workout_id}`}
        titleAs="h2"
        aria-label={`Next time: ${goal}. Last session${day ? ` ${day}` : ""}`}
        title={(
          <>
            <span className="block text-xs font-medium text-muted-foreground">Next time</span>
            {/* A value and its unit never break: the line wraps between the two pieces and the size stops at the screen width (vw). */}
            <span className="block text-[min(1.5rem,6.5vw)] font-bold leading-tight tabular-nums">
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
        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{nextTimeNote(target)}</p>
        <p className="mt-2 break-words text-sm tabular-nums">
          <span className="text-muted-foreground">Last{day ? ` · ${day}` : ""}: </span>
          {sets.join(" · ")}
        </p>
      </LinkCard>
    </section>
  );
}

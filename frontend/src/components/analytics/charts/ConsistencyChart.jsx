// Days trained per week as bars, oldest first; the last week is the current one, outlined while in progress.
// One week at a time is described in the line above the bars: tap it, or move with the arrow keys.
import { useRef, useState } from "react";
import { cn } from "../../../lib/utils";
import { formatWeekRange, formatWeekStart } from "../../../utils/isoWeek";

const MIN_SCALE = 4; // keeps one day from filling the chart

// `goal`: the one that week had; weeks before the first goal are not judged
function barClass(count, goal, inProgress) {
  if (inProgress) return "min-h-[8px] border-2 border-dashed border-primary bg-primary/20";
  if (!count) return "min-h-[3px] bg-muted-foreground/40";
  return !goal || count >= goal ? "bg-primary" : "bg-primary/50";
}

export default function ConsistencyChart({ weeks, goal }) {
  const last = weeks.length - 1;
  const [picked, setPicked] = useState(null);
  const buttons = useRef([]);
  const shown = picked ?? last;
  const scale = Math.max(MIN_SCALE, goal || 0, ...weeks.map((w) => w.dayCount));

  const describe = ({ week, dayCount }, i) =>
    `${i === last ? "This week so far" : formatWeekRange(week)}: ${dayCount} ${dayCount === 1 ? "day" : "days"}`;

  const onKeyDown = (e, i) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // browser shortcuts, e.g. Alt+Left
    const target = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: last }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    buttons.current[Math.min(last, Math.max(0, target))].focus();
  };

  return (
    <div className="space-y-2">
      {/* Each bar's button has the same text as its name */}
      <p aria-hidden="true" className="text-sm leading-5 num">{describe(weeks[shown], shown)}</p>
      <div role="group" aria-label="Days trained per week" className="relative flex h-28">
        {weeks.map((w, i) => (
          <button
            key={w.week}
            ref={(el) => { buttons.current[i] = el; }}
            type="button"
            aria-label={describe(w, i)}
            tabIndex={i === shown ? 0 : -1}
            onClick={() => setPicked(i)}
            onFocus={() => setPicked(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              "flex h-full min-w-0 flex-1 items-end justify-center rounded px-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-0.5",
              i === picked && "bg-muted"
            )}
          >
            <span
              className={cn("block w-full max-w-[2rem] rounded", barClass(w.dayCount, w.goal, i === last))}
              style={{ height: `${(w.dayCount / scale) * 100}%` }}
            />
          </button>
        ))}
        {goal ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-muted-foreground"
            style={{ bottom: `${(goal / scale) * 100}%` }}
          />
        ) : null}
      </div>
      <div className="flex justify-between gap-2 text-xs text-muted-foreground num">
        <span>{last > 0 && formatWeekStart(weeks[0].week)}</span>
        {goal ? <span>Dashed line: goal of {goal}</span> : null}
        <span>This week</span>
      </div>
    </div>
  );
}

// One lift of the Area page's list. A tap selects it for the hero; the selected row is open: best weight by reps and
// the way to the exercise page.
import { ChevronRight } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router-dom";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { changePercent, chartOf, repsCells, rowLabel, rowText } from "../../utils/areaLifts";
import { dayNumber } from "../../utils/chartRange";

const DETAIL = "text-[length:min(0.8125rem,4.875vw)]";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** The lift's line in small, `points` as the big chart draws them; decorative (the row says it in words). */
function LiftSpark({ points, selected }) {
  if (!points || points.length < 2) return <span className="w-14" />;
  const days = points.map((p) => dayNumber(p.x));
  const values = points.map((p) => p.value);
  const lo = Math.min(...values);
  const range = Math.max(...values) - lo;
  const x = (i) => 2 + ((days[i] - days[0]) / (days[days.length - 1] - days[0])) * 52;
  const y = (v) => (range ? 21 - ((v - lo) / range) * 18 : 12);
  return (
    <svg viewBox="0 0 56 24" width="56" height="24" aria-hidden="true" className={selected ? "text-primary" : "text-muted-foreground"}>
      <polyline points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} fill="none"
        stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function RepsCells({ lift, unit }) {
  const cells = repsCells(lift, unit);
  if (!cells.length) return null;
  return (
    <>
      <p className={cn("px-4 text-muted-foreground", DETAIL)}>Best weight by reps, {unit}</p>
      {/* five in a row; large text on a narrow screen: a second row */}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(1.7rem,1fr))] gap-1.5 px-4 pt-2 text-center">
        {cells.map((cell) => (
          <li key={cell.reps} data-record={cell.record || undefined}
            className={cn("flex min-h-[58px] min-w-0 flex-col justify-center rounded-xl", cell.record ? "bg-primary/20 text-primary" : cell.text !== "–" && "bg-background")}>
            <span className="sr-only">{cell.label}</span>
            <span aria-hidden="true" className={cn("text-[length:min(0.75rem,3.4vw)]", !cell.record && "text-muted-foreground")}>{cell.reps}</span>
            <span aria-hidden="true" className={cn("text-[length:min(0.9375rem,4vw)] font-semibold tabular-nums", cell.text === "–" && "text-muted-foreground")}>{cell.text}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function LiftRow({ lift, name, period, selected, onSelect }) {
  const unit = useWeightUnit();
  const panel = useId();
  const percent = changePercent(lift, period, unit);
  return (
    <li className={cn(selected && "bg-muted")}>
      <button type="button" aria-expanded={selected} aria-controls={selected ? panel : undefined}
        aria-label={rowLabel(lift, name, period, unit)} onClick={() => onSelect(lift.exercise_id)}
        className={cn("flex min-h-[68px] w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-left", FOCUS)}>
        {/* narrower than this, the line and the percent go under the text */}
        <span className="min-w-[min(100%,7.5rem)] flex-1">
          <span className="block break-words text-[length:min(0.9375rem,5.25vw)] font-semibold leading-snug">{name}</span>
          <span className={cn("block break-words tabular-nums text-muted-foreground", DETAIL)}>{rowText(lift, period, unit)}</span>
        </span>
        <span className="flex shrink-0 items-center gap-3">
          <span className="shrink-0"><LiftSpark points={chartOf(lift, period, unit)?.data} selected={selected} /></span>
          {/* an empty percent keeps its place, so the lines stay in one column */}
          {(percent || lift.periods?.[period]) && (
            <span className={cn("w-[2.9em] shrink-0 text-right text-[length:min(1.0625rem,5vw)] font-semibold tabular-nums", percent.startsWith("+") ? "text-foreground" : "text-muted-foreground")}>
              {percent}
            </span>
          )}
        </span>
      </button>
      {selected && (
        <div id={panel}>
          <RepsCells lift={lift} unit={unit} />
          <Link to={`/exercises/${lift.exercise_id}`} data-tap="link"
            className={cn("mt-1 flex min-h-[48px] items-center justify-between gap-3 px-4 py-2 text-[length:min(0.9375rem,5.25vw)] font-medium", FOCUS)}>
            <span className="min-w-0 break-words">Open {name}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>
      )}
    </li>
  );
}

// Days trained per week as bars under the goal line (Consistency sheet). `weeks`: `weekBars` of utils/consistency.js
// (oldest first, the last one is this week); `label` says it in words (`weekBarsLabel`), the picture itself is one image.
// A week that met the goal it had is solid, one that did not is light; a Break week is a dashed outline; none = a stub.
// The running week under its goal is an outline (in progress, not missed).
import { cn } from "../../lib/utils";
import { formatShortDate } from "../../utils/formatDate";

const HEIGHT = 96; // px of the plot

const barLook = (w) => {
  if (w.onBreak) return "border border-dashed border-muted-foreground/60";
  if (!w.dayCount) return "bg-muted-foreground/30";
  if (w.current && w.goal && w.dayCount < w.goal) return "border border-b-0 border-primary bg-primary/10";
  return !w.goal || w.dayCount >= w.goal ? "bg-primary" : "bg-primary/40";
};

export function WeekBars({ weeks, goal, label }) {
  const top = Math.max(goal || 0, 1, ...weeks.map((w) => w.dayCount));
  const y = (n) => Math.round((n / top) * HEIGHT);
  const barHeight = (w) => (w.onBreak ? 12 : w.dayCount ? Math.max(6, y(w.dayCount)) : 3);
  return (
    <div role="img" aria-label={label} className="select-none">
      <div className="relative mt-5" style={{ height: HEIGHT }}>
        <div className="absolute inset-0 flex items-end gap-[6px] border-b">
          {weeks.map((w) => (
            <span
              key={w.id}
              data-testid="week-bar"
              data-state={w.onBreak ? "break" : w.current ? "current" : w.met === null ? "open" : w.met ? "met" : "under"}
              className={cn("min-w-0 flex-1 rounded-t-[4px]", barLook(w))}
              style={{ height: barHeight(w) }}
            />
          ))}
        </div>
        {goal > 0 && (
          <>
            <div className="absolute inset-x-0 border-t border-dashed border-foreground" style={{ bottom: y(goal) }} />
            <span className="absolute left-0 text-[11px] font-semibold leading-4 text-foreground" style={{ bottom: y(goal) + 2 }}>goal {goal}</span>
          </>
        )}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-[11px] leading-4 text-muted-foreground">
        <span>{weeks.length > 1 ? formatShortDate(weeks[0].id) : ""}</span>
        <span className="font-semibold text-foreground">This week</span>
      </div>
    </div>
  );
}

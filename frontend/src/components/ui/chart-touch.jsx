// What a touchable chart shows while a point is held (hooks/useChartTouch.js).
import { cn } from "../../lib/utils";

/**
 * The line above a chart: its usual caption (children), or `held` (a string) in its place. The usual caption keeps its
 * room and the held text is one line whose size stops growing on a narrow screen, so nothing moves.
 * `date` and `more` (a second series) follow it after commas; when the line is too long the date is never what is cut.
 */
export function ChartCaption({ held, date, more, className, children }) {
  return (
    <div data-part="chart-caption" className={cn("relative min-h-[1rem] text-xs text-muted-foreground", className)}>
      <div className={cn(held && "invisible")}>{children}</div>
      {held && (
        <p className="absolute inset-x-0 top-0 flex text-[length:min(0.75rem,3.75vw)] font-semibold leading-4 text-foreground num">
          <span className="min-w-0 truncate">{held}</span>
          {date && <span className="shrink-0 whitespace-pre">{`, ${date}`}</span>}
          {more && <span className="min-w-0 truncate whitespace-pre">{`, ${more}`}</span>}
        </p>
      )}
    </div>
  );
}

/** The vertical line and dot at the held point; `x`, `y` and `bottom` (where the x-axis is) as CSS lengths in the plot. */
export function ChartMarker({ x, y, bottom = 0 }) {
  return (
    <div data-part="chart-marker" className="pointer-events-none absolute inset-0">
      <span className="absolute top-0 w-px -translate-x-1/2 bg-muted-foreground" style={{ left: x, bottom }} />
      <span className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground" style={{ left: x, top: y }} />
    </div>
  );
}

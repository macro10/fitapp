// A Strength Goal's line against its goal (Strength goal sheet). Props are `goalChart` of utils/strengthGoal.js:
// `points` [{ x: Workout Day, value }] oldest first, `goal` { value, label } = the dashed goal line with its name,
// `projection` { x, label } | null = a dotted line from the latest point to the goal line in the projected month.
// `caption` names the line, `formatValue(v)` gives "185 lb". `label` says it all in one sentence, the picture itself is one image.
// Press or drag along it (hooks/useChartTouch.js): the caption shows the nearest point. Words are HTML, so they grow with the text size.
import { cn } from "../../lib/utils";
import { nearestIndex, useChartTouch } from "../../hooks/useChartTouch";
import { formatShortDate } from "../../utils/formatDate";
import { ChartCaption, ChartMarker } from "./chart-touch";

const HEIGHT = "max(140px, 8.75rem)"; // the plot grows with the text size, so the labels keep their room
const LABEL_ROOM = 20; // % of the plot a label line and its offset take (1rem + 0.5rem of 8.75rem, and some air)
const PRIMARY = "hsl(var(--primary))";
const BASE = 92; // the x-axis, in % of the plot
const dayNumber = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
const DOT = "absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2";

/**
 * Where the latest point's label is written, from its dot (x, y in % of the plot, y grows downward; `prevY` = the point
 * before it): never on the line, the dotted projection (it leaves up and to the right) or the goal line.
 * Under and to the right is free when the line rises into the point; near the right edge it goes up and to the left
 * if the goal line leaves the room. A level or falling line leaves the room under it on the left.
 */
export function nowLabelPlace({ lastX, lastY, goalY, prevY }) {
  const rises = prevY != null && prevY > lastY;
  if (lastX < 50) return { under: true, anchor: "start" };
  if (!rises) return { under: true, anchor: "end" };
  return lastY - goalY >= LABEL_ROOM ? { under: false, anchor: "end" } : { under: true, anchor: "start" };
}

export function GoalChart({ points, goal, projection, nowLabel, firstLabel, lastLabel, label, caption, formatValue }) {
  const { held, touchProps } = useChartTouch((px, width) => nearestIndex(points.map((p) => x(p.x)), (px / width) * 100), JSON.stringify(points));
  if (!points?.length) return null;
  const last = points[points.length - 1];
  const start = dayNumber(points[0].x);
  const span = Math.max(dayNumber(projection ? projection.x : last.x) - start, 1);
  const x = (iso) => 3 + ((dayNumber(iso) - start) / span) * 94;
  const values = [...points.map((p) => p.value), goal.value];
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const y = (v) => 70 - ((v - low) / range) * 50;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.x)} ${y(p.value)}`).join(" ");
  const lastX = x(last.x);
  const lastY = y(last.value);
  const goalY = y(goal.value);
  const place = nowLabelPlace({ lastX, lastY, goalY, prevY: points.length > 1 ? y(points[points.length - 2].value) : null });
  const gap = (percent) => <span aria-hidden="true" style={{ flex: `0 1 calc(${percent}% + 0.5rem)` }} />; // shrinks: the label stays inside
  const point = points[held];
  return (
    <div role="img" aria-label={label} className="select-none">
      <ChartCaption held={point && formatValue(point.value)} date={point && formatShortDate(point.x)}>{caption}</ChartCaption>
      <div data-part="plot" {...touchProps} className="relative" style={{ ...touchProps.style, height: HEIGHT }}>
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          <line x1="0" x2="100" y1={BASE} y2={BASE} stroke="hsl(var(--border))" vectorEffect="non-scaling-stroke" />
          <line data-part="goal-line" x1="0" x2="100" y1={goalY} y2={goalY} stroke="hsl(var(--foreground))" strokeWidth="1.2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          {points.length > 1 && <path d={`${line} L${lastX} ${BASE} L${x(points[0].x)} ${BASE} Z`} fill={PRIMARY} fillOpacity="0.08" />}
          {points.length > 1 && <path d={line} fill="none" stroke={PRIMARY} strokeWidth="2" vectorEffect="non-scaling-stroke" />}
          {projection && (
            <line
              data-part="projection" x1={lastX} y1={lastY} x2={x(projection.x)} y2={goalY}
              stroke={PRIMARY} strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <span className="absolute left-0 text-[11px] font-semibold leading-4 text-foreground num" style={{ bottom: `calc(${100 - goalY}% + 2px)` }}>{goal.label}</span>
        {projection && <span className={`${DOT} border-primary bg-background`} style={{ left: `${x(projection.x)}%`, top: `${goalY}%` }} />}
        <span className={`${DOT} border-background bg-primary`} style={{ left: `${lastX}%`, top: `${lastY}%` }} />
        {nowLabel && (
          <div
            data-part="now-label" data-place={`${place.under ? "under" : "over"}-${place.anchor}`}
            className={cn("pointer-events-none absolute inset-x-0 flex", place.anchor === "end" && "justify-end", point && "invisible")}
            style={place.under ? { top: `calc(${lastY}% + 0.5rem)` } : { bottom: `calc(${100 - lastY}% + 0.5rem)` }}
          >
            {place.anchor === "start" && gap(lastX)}
            <span className="shrink-0 whitespace-nowrap text-xs font-semibold leading-4 text-foreground num">{nowLabel}</span>
            {place.anchor === "end" && gap(100 - lastX)}
          </div>
        )}
        {point && <ChartMarker x={`${x(point.x)}%`} y={`${y(point.value)}%`} bottom={`${100 - BASE}%`} />}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-[11px] leading-4 text-muted-foreground">
        <span>{points.length > 1 || projection ? firstLabel : ""}</span>
        <span>{projection ? projection.label : lastLabel}</span>
      </div>
    </div>
  );
}

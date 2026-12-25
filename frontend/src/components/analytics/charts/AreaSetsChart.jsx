// Sets per week on the Area page: 8 windows of 7 days, the last one emphasised, against the usual. Read-only.
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../../lib/utils";
import { areaChartSummary, shownUsual } from "../../../utils/areaVerdict";
import { formatShortDate } from "../../../utils/formatDate";

// All sizes are in em of the chart's own text, so the picture grows with the user's text size.
const BAR_HEIGHT = 8; // the top of the scale
const LABEL = 1.25; // the height of a bar's number
const GAP = 0.15; // between a number and the bar top or the usual line
const LABEL_ROOM = LABEL + 2 * GAP; // above the tallest bar or the usual line, for a number
const COLUMN_GAP = 0.67;
const COMPACT_GAP = 0.33;
const COMPACT_SCALE = 0.75; // the numbers' size when they are too wide for their bars
const SPARE_PX = 2; // on each side of a number inside its bar
const NUMBER_GAP_PX = 6; // between the numbers of neighbours, or "10 10 10" reads as one number
const MIDDLE_DATE_FROM = 18; // chart width from which three labels fit under the bars

/**
 * Where a bar's number goes (heights in em): inside the bar top when the bar is tall enough and the number
 * `fits` its width, else above it; never across the usual line: a number that would sit on the line goes above it.
 */
export function numberPlace(bar, usual, fits = true) {
  const crossed = (bottom) => usual != null && usual > bottom - GAP && usual < bottom + LABEL + GAP;
  const inside = bar - LABEL - GAP;
  if (fits && inside >= 2 * GAP && !crossed(inside)) return { inside: true, bottom: inside };
  const above = bar + GAP;
  return { inside: false, bottom: crossed(above) ? usual + GAP : above };
}

const textWidth = (text) => [...text].reduce((sum, char) => sum + (char === "." ? 0.3 : 0.56), 0);

/**
 * What fits in a chart `width` em wide, its text `font` px tall (width null: not measured, all of it).
 * `compact`: the numbers are too wide for their columns, so they get smaller and the columns closer;
 * `middleDate`: room for a third date label; `fits[i]`: number i fits inside its bar with 2 px to spare on each
 * side; `shown[i]`: number i is shown: all of them, or, when neighbours would come within 6 px of each other, only
 * the last bar's and the tallest other bar's whose number stays 6 px clear of the last one. Never rounded.
 */
export function chartFit(width, numbers, font) {
  const all = numbers.map(() => true);
  if (!width) return { compact: false, middleDate: true, fits: all, shown: all };
  const full = numbers.map((number) => textWidth(String(number)));
  const compact = Math.max(0, ...full) > (width - 7 * COLUMN_GAP) / 8 + COLUMN_GAP / 2;
  const gap = compact ? COMPACT_GAP : COLUMN_GAP;
  const column = (width - 7 * gap) / 8;
  const widths = full.map((text) => text * (compact ? COMPACT_SCALE : 1));
  const spare = font ? SPARE_PX / font : 0;
  const room = font ? NUMBER_GAP_PX / font : 0; // not measured: the numbers must only not touch
  const close = (a, b) => {
    const between = (column + gap) * Math.abs(a - b) - (widths[a] + widths[b]) / 2;
    return between <= 0 || between < room;
  };
  const last = numbers.length - 1;
  let shown = all;
  if (numbers.some((_, i) => i < last && close(i, i + 1))) {
    let tallest = -1;
    numbers.forEach((number, i) => {
      if (i < last && !close(i, last) && (tallest < 0 || number >= numbers[tallest])) tallest = i;
    });
    shown = numbers.map((_, i) => i === last || i === tallest);
  }
  return { compact, middleDate: width >= MIDDLE_DATE_FROM, fits: widths.map((text) => text + 2 * spare <= column), shown };
}

// The element's width in em of its own text, and that text's size in px
function useSize(ref) {
  const [size, setSize] = useState({ width: null, font: null });
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => {
      const font = parseFloat(window.getComputedStyle(el).fontSize);
      const width = el.clientWidth && font ? el.clientWidth / font : null;
      setSize((was) => (was.width === width && was.font === font ? was : { width, font }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

export default function AreaSetsChart({ weeks, usualSets }) {
  const chart = useRef(null);
  const { width, font } = useSize(chart);
  if (!weeks?.length) return null;
  const last = weeks.length - 1;
  const middle = Math.floor(last / 2);
  const usual = usualSets || null;
  const empty = weeks.every((week) => !week.sets); // nothing logged yet: bare bars, no row of zeros
  const top = Math.max(1, usual || 0, ...weeks.map((week) => week.sets));
  const height = (sets) => (sets / top) * BAR_HEIGHT;
  const lastDay = new Date(`${weeks[last].ends_on}T00:00:00`);
  const day = (week) => formatShortDate(week.ends_on, lastDay);
  const { compact, middleDate, fits, shown } = chartFit(width, weeks.map((week) => week.sets), font);
  const columns = { columnGap: `${compact ? COMPACT_GAP : COLUMN_GAP}em` };

  return (
    <div
      ref={chart}
      role="img"
      aria-label={areaChartSummary({ weeks, usual_sets: usualSets })}
      className="text-xs text-muted-foreground num"
      style={{ lineHeight: `${LABEL}em` }}
    >
      {usual && (
        <div className="mb-1 flex items-center justify-end gap-1.5 font-semibold text-foreground">
          <span className="w-5 border-t border-dashed border-foreground" />
          usual {shownUsual(usual)}
        </div>
      )}
      <div className="relative" style={{ height: `${BAR_HEIGHT + LABEL_ROOM}em` }}>
        <div className="grid h-full grid-cols-8" style={columns}>
          {weeks.map((week, i) => {
            const bar = Math.max(0.15, height(week.sets));
            const place = numberPlace(bar, usual && height(usual), fits[i]);
            return (
              <div key={week.ends_on} className="relative min-w-0">
                <div
                  data-bar={i === last ? "last" : "before"}
                  className={cn("absolute inset-x-0 bottom-0 rounded-t", i === last ? "bg-primary" : "bg-primary/30")}
                  style={{ height: `${bar}em` }}
                />
                {!empty && shown[i] && (
                  <div
                    data-number={place.inside ? "inside" : "above"}
                    className={cn(
                      "absolute inset-x-0 flex items-center justify-center whitespace-nowrap",
                      i === last && "font-bold",
                      place.inside ? (i === last ? "text-primary-foreground" : "text-foreground") : i === last && "text-foreground"
                    )}
                    style={{ bottom: `${place.bottom}em`, height: `${LABEL}em` }}
                  >
                    <span style={compact ? { fontSize: `${COMPACT_SCALE}em` } : undefined}>
                      {week.sets}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {usual && (
          <div
            data-usual-line
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground"
            style={{ bottom: `${height(usual)}em` }}
          />
        )}
      </div>
      {middleDate ? (
        <div className="grid grid-cols-8 border-t pt-1.5" style={columns}>
          <span className="whitespace-nowrap">{day(weeks[0])}</span>
          {last > 1 && (
            <span className="flex justify-center whitespace-nowrap" style={{ gridColumnStart: middle + 1 }}>{day(weeks[middle])}</span>
          )}
          <span className="flex justify-end whitespace-nowrap font-semibold text-foreground" style={{ gridColumnStart: last + 1 }}>
            Last 7 days
          </span>
        </div>
      ) : (
        <div className="flex justify-between gap-2 border-t pt-1.5">
          <span className="whitespace-nowrap">{day(weeks[0])}</span>
          <span className="text-right font-semibold text-foreground">Last 7 days</span>
        </div>
      )}
    </div>
  );
}

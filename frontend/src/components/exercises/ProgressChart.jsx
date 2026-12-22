// The exercise detail chart: one dot per session, straight lines, 6M / 1Y / All (kept per history entry),
// a time axis with long gaps dashed. Read-only. A range without sessions is shown disabled, and the chart falls back
// to the smallest wider one that has some.
import { useMemo } from "react";
import { ChoiceGroup } from "../ui/choice-group";
import { TrendChart } from "../ui/trend-chart";
import { useScreenState } from "../../contexts/NavigationContext";
import { toDateKey } from "../../utils/bodyWeight";
import { CHART_RANGES, DEFAULT_RANGE, pointsInRange, rangeName, usableRange } from "../../utils/chartRange";
import { convertWeight } from "../../utils/weight";

const capital = (text) => text[0].toUpperCase() + text.slice(1);

/** The chart's reference line, in the user's unit: the Current Est. 1RM, or the all-time best ("Best") without one. */
export function e1rmReference(records, unit) {
  const e1rm = records?.current_e1rm ?? records?.best_e1rm;
  if (!e1rm) return undefined;
  return { value: convertWeight(e1rm.value, "lb", unit), label: records.current_e1rm ? "Current" : "Best" };
}

export function ProgressChart({ data, label, unit, formatValue, reference, today = toDateKey() }) {
  const [wanted, setWanted] = useScreenState("chart-range", DEFAULT_RANGE);
  const points = useMemo(() => data.map((p) => ({ x: p.workout_day, value: p.value })), [data]);
  const range = usableRange(points, wanted, today);
  const options = useMemo(() => CHART_RANGES.map((r) => ({
    value: r.key, label: r.label, ariaLabel: capital(r.name),
    disabled: points.length > 0 && pointsInRange(points, r.key, today).length === 0,
  })), [points, today]);
  const shown = pointsInRange(points, range, today);
  const before = shown.length ? points[points.indexOf(shown[0]) - 1]?.x : undefined; // sessions are oldest first
  return (
    <>
      <ChoiceGroup label={`${label} chart range`} labelHidden size="sm" className="mb-2"
        options={options} value={range} onChange={setWanted} />
      <TrendChart sessions data={shown} before={before} range={rangeName(range)} reference={reference}
        label={label} unit={unit} formatValue={formatValue} />
    </>
  );
}

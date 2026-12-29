// The exercise detail chart: one dot per session, straight lines, 6M / 1Y / All (kept per history entry),
// a time axis with long gaps dashed. A range without sessions is shown disabled, and the chart falls back
// to the smallest wider one that has some.
import { useMemo } from "react";
import { ChoiceGroup } from "../ui/choice-group";
import { TrendChart } from "../ui/trend-chart";
import { useScreenState } from "../../contexts/NavigationContext";
import { toDateKey } from "../../utils/bodyWeight";
import { CHART_RANGES, DEFAULT_RANGE, pointsInRange, rangeName, usableRange } from "../../utils/chartRange";

const capital = (text) => text[0].toUpperCase() + text.slice(1);

// `range` + `onRangeChange`: the page owns the wanted range (its verdict follows it); without them the chart keeps its own.
export function ProgressChart({ data, label, unit, formatValue, reference, range: pageRange, onRangeChange, today = toDateKey() }) {
  const [ownRange, setOwnRange] = useScreenState("chart-range", DEFAULT_RANGE);
  const wanted = pageRange ?? ownRange;
  const setWanted = onRangeChange ?? setOwnRange;
  const points = useMemo(() => data.map((p) => ({ x: p.workout_day, value: p.value, label: p.label, spoken: p.spoken, held: p.held })), [data]);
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

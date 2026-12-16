// A lift's best Estimated 1RM per workout over the last 12 weeks, as a small line in the current text color.
// Points sit at their day, so a line that stops early means no recent workouts.
import { parseDay } from "../../../utils/formatDate";

const DAYS = 84;
const WIDTH = 84;
const HEIGHT = 32;
const PAD = 4; // room for the end dot
const MIN_RANGE = 0.05; // of the best: smaller changes stay small instead of filling the height

/** points: [{ workout_day, value }] oldest first; today: 'YYYY-MM-DD' */
export default function LiftTrendLine({ points, today, label }) {
  if (new Set(points.map((p) => p.workout_day)).size < 2) return null; // one day makes no line
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const range = Math.max(high - low, high * MIN_RANGE);
  const middle = (high + low) / 2;
  const coords = points.map((p) => {
    const daysAgo = Math.round((parseDay(today) - parseDay(p.workout_day)) / 86400000);
    return [
      WIDTH - PAD - (daysAgo / (DAYS - 1)) * (WIDTH - 2 * PAD),
      HEIGHT / 2 - ((p.value - middle) / range) * (HEIGHT - 2 * PAD),
    ].map((n) => Number(n.toFixed(1)));
  });
  const [endX, endY] = coords[coords.length - 1];
  return (
    <svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} fill="none" role="img" aria-label={label} className="shrink-0">
      <polyline points={coords.join(" ")} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={endX} cy={endY} r="3" fill="currentColor" />
    </svg>
  );
}

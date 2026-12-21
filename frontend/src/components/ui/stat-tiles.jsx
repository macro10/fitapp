// Stat tiles (docs/ui-conventions.md #4): a row of boxed stats ("Volume / Exercises / Sets"), one per item,
// each a ui/stat. Up to 3 share a row and wrap when the text is enlarged; 4 go two by two.
import { cn } from "../../lib/utils";
import { formatVolumeFull } from "../../utils/weight";
import { Stat } from "./stat";

export function StatTiles({ items, label = "Stats", className }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  const cols = shown.length === 4 ? "grid-cols-2" : "grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))]";
  return (
    <ul role="list" aria-label={label} className={cn("grid gap-2", cols, className)}>
      {shown.map((item) => (
        <li key={item.label} className="min-w-0 rounded-xl border bg-card px-3 py-2.5">
          <Stat size="sm" value={item.value} label={item.label} note={item.note} />
        </li>
      ))}
    </ul>
  );
}

const minutes = (sec) => `${Math.max(1, Math.round(sec / 60))} min`;

/**
 * The stat items of a workout: Volume (lb, shown in `unit`), Exercises, Sets, then Duration when given.
 * `showVolume: false` drops Volume (cardio-only workouts).
 */
export function workoutStatItems({ volume, exerciseCount, setCount, durationSec }, unit = "lb", { showVolume = true } = {}) {
  return [
    showVolume && { label: "Volume", value: formatVolumeFull(volume || 0, unit) },
    { label: "Exercises", value: exerciseCount },
    { label: "Sets", value: setCount },
    durationSec > 0 && { label: "Duration", value: minutes(durationSec) },
  ].filter(Boolean);
}

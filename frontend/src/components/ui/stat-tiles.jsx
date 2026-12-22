// Stat tiles (docs/ui-conventions.md #4): a row of boxed stats ("Volume / Exercises / Sets"), one per item,
// each a ui/stat. Up to 3 share a row and wrap when the text is enlarged or a value is long; 4 go two by two.
// A value never breaks inside "1,284,300 lb": it keeps one line, long values a step smaller, and its tile grows.
import { cn } from "../../lib/utils";
import { formatVolumeFull } from "../../utils/weight";
import { Stat } from "./stat";
import { InfoCard } from "./card";

export function StatTiles({ items, label = "Stats", className }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  const basis = shown.length === 4 ? "basis-[calc(50%-0.25rem)]" : "basis-[5.5rem]";
  return (
    <ul role="list" aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {shown.map((item) => (
        <li key={item.label} className={cn("grow", basis)}>
          <InfoCard className="h-full rounded-xl px-3 py-2.5">
            <Stat size="sm" value={<TileValue value={item.value} />} label={item.label} note={item.note} />
          </InfoCard>
        </li>
      ))}
    </ul>
  );
}

const LONG = 9; // "12,450 lb" still fits the big step

function TileValue({ value }) {
  const text = String(value).replace(/ /g, "\u00A0");
  return <span className={cn("whitespace-nowrap", text.length > LONG && "text-base")}>{text}</span>;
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

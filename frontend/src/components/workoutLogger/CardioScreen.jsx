// Cardio form (a Cardio Entry for a cardio exercise): duration wheels (mm:ss, tap to type),
// optional distance with a mi/km toggle, live pace, and one Save button. No sets list,
// reps/weight wheels, rest timer or "+ Superset".
import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { WheelPicker, WheelPickerWrapper } from "../ui/wheel-picker";
import { cn } from "../../lib/utils";
import {
  DISTANCE_UNITS,
  formatDistance,
  formatDuration,
  formatPace,
  parseDuration,
} from "../../utils/cardio";

const WHEEL_ITEM_HEIGHT = 40;
export const MAX_MINUTES = 599;
const MAX_DURATION_SEC = MAX_MINUTES * 60 + 59;
const MAX_DISTANCE = 99999;

const options = (count) =>
  Array.from({ length: count }, (_, i) => ({ label: String(i).padStart(2, "0"), value: String(i) }));
const minuteOptions = Array.from({ length: MAX_MINUTES + 1 }, (_, i) => ({ label: String(i), value: String(i) }));
const secondOptions = options(60);

const Label = ({ children, ...props }) => (
  <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-muted-foreground" {...props}>
    {children}
  </span>
);

/** A readout that turns into a text input on tap. Commits on Enter/blur, Escape cancels. */
function TapToType({ display, editValue, onCommit, label, typeLabel, inputMode, placeholder, testId }) {
  const [draft, setDraft] = useState(null);
  const settledRef = useRef(false);
  if (draft !== null) {
    const settle = (save) => {
      if (settledRef.current) return;
      settledRef.current = true;
      if (save) onCommit(draft);
      setDraft(null);
    };
    return (
      <input
        autoFocus
        type="text"
        inputMode={inputMode}
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => settle(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") settle(true);
          if (e.key === "Escape") settle(false);
        }}
        className="h-11 w-32 rounded-md border bg-background px-2 text-center text-lg font-semibold num focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    );
  }
  return (
    <button
      type="button"
      aria-label={typeLabel}
      onClick={() => { settledRef.current = false; setDraft(editValue); }}
      className="flex h-11 min-w-[6rem] items-center justify-center gap-1.5 rounded-md border border-dashed px-3 text-lg font-semibold num hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span data-testid={testId}>{display}</span>
      <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

/**
 * `initial` ({ duration_sec, distance, distance_unit }) seeds the form; `isUpdate` labels the
 * button "Update" (a reopened entry). `onSave(entry)` gets { duration_sec, distance, distance_unit }
 * (distance/unit null without a distance); a zero duration calls `onClear()` instead.
 */
export function CardioScreen({ exercise, initial = null, isUpdate = false, onSave, onClear, onBack }) {
  const [duration, setDuration] = useState(() => Math.min(Number(initial?.duration_sec) || 0, MAX_DURATION_SEC));
  const [distance, setDistance] = useState(() =>
    initial?.distance != null && Number(initial.distance) > 0 ? Number(initial.distance) : null
  );
  const [unit, setUnit] = useState(() =>
    DISTANCE_UNITS.includes(initial?.distance_unit) ? initial.distance_unit : "mi"
  );
  const minutes = Math.floor(duration / 60);
  const seconds = duration % 60;
  const pace = formatPace(duration, distance, unit);

  const commitDuration = (text) => {
    const sec = parseDuration(text);
    if (sec != null) setDuration(Math.min(sec, MAX_DURATION_SEC));
  };
  const commitDistance = (text) => {
    const t = String(text).trim();
    if (t === "") return setDistance(null);
    const d = Number(t.replace(",", "."));
    if (Number.isFinite(d) && d >= 0) setDistance(d > 0 ? Math.min(Math.round(d * 100) / 100, MAX_DISTANCE) : null);
  };

  const handleSave = () => {
    if (duration <= 0) return onClear();
    onSave({
      duration_sec: duration,
      distance: distance ?? null,
      distance_unit: distance != null ? unit : null,
    });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title={exercise?.name || "Cardio"} subtitle="Cardio" onBack={onBack} backLabel="Back to workout" />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4" data-testid="cardio-form">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Label id="duration-label">Duration</Label>
            <TapToType
              display={formatDuration(duration)}
              editValue={duration ? formatDuration(duration) : ""}
              onCommit={commitDuration}
              label="Duration (mm:ss)"
              typeLabel="Type duration"
              inputMode="numeric"
              placeholder="mm:ss"
              testId="duration-value"
            />
          </div>
          <div className="flex gap-4" aria-labelledby="duration-label">
            <div className="flex-1">
              <Label id="minutes-label">Min</Label>
              <div className="rounded-lg border bg-background" aria-labelledby="minutes-label">
                <WheelPickerWrapper className="w-full">
                  <WheelPicker
                    options={minuteOptions}
                    value={String(minutes)}
                    onValueChange={(v) => setDuration(Number(v) * 60 + seconds)}
                    infinite={false}
                    optionItemHeight={WHEEL_ITEM_HEIGHT}
                  />
                </WheelPickerWrapper>
              </div>
            </div>
            <div className="flex-1">
              <Label id="seconds-label">Sec</Label>
              <div className="rounded-lg border bg-background" aria-labelledby="seconds-label">
                <WheelPickerWrapper className="w-full">
                  <WheelPicker
                    options={secondOptions}
                    value={String(seconds)}
                    onValueChange={(v) => setDuration(minutes * 60 + Number(v))}
                    infinite={false}
                    optionItemHeight={WHEEL_ITEM_HEIGHT}
                  />
                </WheelPickerWrapper>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-2">
          <Label>Distance (optional)</Label>
          <div className="flex items-center justify-between gap-2">
            <TapToType
              display={distance != null ? formatDistance(distance) : "—"}
              editValue={distance != null ? formatDistance(distance) : ""}
              onCommit={commitDistance}
              label={`Distance (${unit})`}
              typeLabel="Type distance"
              inputMode="decimal"
              placeholder="0.0"
              testId="distance-value"
            />
            <div role="radiogroup" aria-label="Distance unit" className="flex overflow-hidden rounded-md border">
              {DISTANCE_UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={unit === u}
                  onClick={() => setUnit(u)}
                  className={cn(
                    "h-11 min-w-[3rem] px-3 text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    unit === u ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent/50"
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </section>

        {pace && (
          <p className="text-center text-lg font-semibold num" data-testid="pace">
            Pace {pace}
          </p>
        )}
      </main>

      <BottomActionBar
        primary={
          <Button className="h-12 rounded-xl text-base" onClick={handleSave}>
            {isUpdate ? "Update" : "Save"}
          </Button>
        }
      />
    </div>
  );
}

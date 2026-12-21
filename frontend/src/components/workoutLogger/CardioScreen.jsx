// Cardio form (a Cardio Entry for a cardio exercise): duration wheels (mm:ss, tap to type),
// optional distance with a mi/km toggle, live pace, and one Save button. No sets list,
// reps/weight wheels, rest timer or "+ Superset".
import { useEffect, useRef, useState } from "react";
import { useFormMemory } from "../../hooks/useFormMemory";
import { History, Pencil } from "lucide-react";
import { Button } from "../ui/button";
import { ChoiceGroup } from "../ui/choice-group";
import { TopBar } from "../ui/top-bar";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { ExerciseHistoryDialog } from "./ExerciseHistoryDialog";
import { HowToButton } from "../exercises/HowTo";
import { WheelPicker, WheelPickerWrapper } from "../ui/wheel-picker";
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
function TapToType({ display, editValue, onStart, onCommit, label, typeLabel, inputMode, placeholder, testId }) {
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
      onClick={() => { settledRef.current = false; onStart?.(); setDraft(editValue); }}
      className="flex h-11 min-w-[6rem] items-center justify-center gap-1.5 rounded-md border border-dashed px-3 text-lg font-semibold num hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span data-testid={testId}>{display}</span>
      <Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

const toDuration = (entry) => Math.min(Number(entry?.duration_sec) || 0, MAX_DURATION_SEC);
const toDistance = (entry) =>
  entry?.distance != null && Number(entry.distance) > 0 ? Number(entry.distance) : null;
const toUnit = (entry, fallback) => (DISTANCE_UNITS.includes(entry?.distance_unit) ? entry.distance_unit : fallback);

/**
 * `initial` ({ duration_sec, distance, distance_unit }) seeds the form: a reopened entry, or the
 * prefill from the last session (which may arrive after mount: it fills only fields the user
 * hasn't started editing). `defaultUnit` is the unit without a distance in `initial`. `isUpdate`
 * labels the button "Update" (a reopened entry). `onSave(entry)` gets { duration_sec, distance,
 * distance_unit } (distance/unit null without a distance); a zero duration calls `onClear()`.
 * `lastSessionLine` / `historySessions` (+ loading/error) feed the last-session line and History sheet.
 */
export function CardioScreen({
  exercise, initial = null, defaultUnit = "mi", isUpdate = false, onSave, onClear, onBack, memoryKey = null,
  lastSessionLine = null, historySessions = [], historyPrs = null, historyLoading = false, historyError = false, onRetryHistory,
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  // What was entered before leaving by back (memoryKey: the draft item), shown on return until saved.
  const [memory, keep, { forget }] = useFormMemory(memoryKey ?? "cardio", {});
  const kept = memoryKey ? memory : {};
  const [duration, setDurationState] = useState(() => ("duration" in kept ? kept.duration : toDuration(initial)));
  const [distance, setDistanceState] = useState(() => ("distance" in kept ? kept.distance : toDistance(initial)));
  const [unit, setUnitState] = useState(() => ("distance" in kept ? kept.unit : toUnit(initial, defaultUnit)));

  // A late prefill fills only what the user hasn't started editing: duration, and distance+unit
  // as one (a prefilled km distance must not land under a unit the user picked).
  const touchedRef = useRef({ duration: "duration" in kept, distance: "distance" in kept });
  const touchDuration = () => { touchedRef.current.duration = true; };
  const touchDistance = () => { touchedRef.current.distance = true; };
  const touch = (setter, current, mark, kept) => (value) => {
    if (value !== current) {
      mark();
      if (memoryKey) keep(kept(value));
    }
    setter(value);
  };
  const setDuration = touch(setDurationState, duration, touchDuration, (v) => ({ duration: v }));
  const setDistance = touch(setDistanceState, distance, touchDistance, (v) => ({ distance: v, unit }));
  const setUnit = touch(setUnitState, unit, touchDistance, (v) => ({ distance, unit: v }));

  const initDuration = initial?.duration_sec;
  const initDistance = initial?.distance;
  const initUnit = initial?.distance_unit;
  useEffect(() => {
    const entry = { duration_sec: initDuration, distance: initDistance, distance_unit: initUnit };
    if (!touchedRef.current.duration) setDurationState(toDuration(entry));
    if (!touchedRef.current.distance) {
      setDistanceState(toDistance(entry));
      setUnitState(toUnit(entry, defaultUnit));
    }
  }, [initDuration, initDistance, initUnit, defaultUnit]);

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
    forget();
    if (duration <= 0) return onClear();
    onSave({
      duration_sec: duration,
      distance: distance ?? null,
      distance_unit: distance != null ? unit : null,
    });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title={exercise?.name || "Cardio"} subtitle="Cardio" onBack={onBack} backLabel="Back to workout" right={<HowToButton exercise={exercise} />} />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4" data-testid="cardio-form">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Label id="duration-label">Duration</Label>
            <TapToType
              display={formatDuration(duration)}
              editValue={duration ? formatDuration(duration) : ""}
              onStart={touchDuration}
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
              onStart={touchDistance}
              onCommit={commitDistance}
              label={`Distance (${unit})`}
              typeLabel="Type distance"
              inputMode="decimal"
              placeholder="0.0"
              testId="distance-value"
            />
            <ChoiceGroup
              label="Distance unit"
              labelHidden
              value={unit}
              onChange={(u) => { touchDistance(); setUnit(u); }}
              options={DISTANCE_UNITS.map((u) => ({ value: u, label: u }))}
              groupClassName="flex"
            />
          </div>
        </section>

        {pace && (
          <p className="text-center text-lg font-semibold num" data-testid="pace">
            Pace {pace}
          </p>
        )}

        {lastSessionLine && (
          <p className="mt-auto text-center text-sm text-muted-foreground num" data-testid="last-session-line">
            {lastSessionLine}
          </p>
        )}
      </main>

      <BottomActionBar
        primary={
          <Button className="h-12 rounded-xl text-base" onClick={handleSave}>
            {isUpdate ? "Update" : "Save"}
          </Button>
        }
      >
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" className="h-11" onClick={() => setHistoryOpen(true)}>
            <History className="h-4 w-4" />
            History
          </Button>
        </div>
      </BottomActionBar>

      <ExerciseHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        exerciseName={exercise?.name}
        exercise={exercise}
        sessions={historySessions}
        prs={historyPrs}
        loading={historyLoading}
        error={historyError}
        onRetry={onRetryHistory}
      />
    </div>
  );
}

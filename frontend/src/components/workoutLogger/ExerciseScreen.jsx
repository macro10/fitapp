// Merged exercise screen: header with exercise + set progress, logged sets list, wheels,
// and a sticky bottom bar (rest timer, History, "Log set N", Done).
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, Check, History, X } from "lucide-react";
import * as SwitchPrimitives from "@radix-ui/react-switch";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { SwipeableRow } from "../ui/swipeable-row";
import { undoToast } from "../ui/undo-toast";
import { WheelPicker, WheelPickerWrapper } from "../ui/wheel-picker";
import { RestTimer } from "./RestTimer";
import { ExerciseHistoryDialog } from "./ExerciseHistoryDialog";

const createOptions = (length, add = 0, step = 1) =>
  Array.from({ length }, (_, i) => {
    const value = (i * step) + add;
    return { label: value.toString(), value: value.toString() };
  });

const repOptions = createOptions(30, 1); // 1-30 reps
const weightOptions = createOptions(101, 0, 5); // 0-500 in steps of 5

// Split a weight into the wheel's 5-lb base and the +2.5 toggle, snapped to what the
// wheel can show (0–500 by 5, plus 2.5) so the logged value always matches the display.
const splitWeight = (w) => {
  const n = parseFloat(w);
  if (Number.isNaN(n)) return { base: "45", small: false };
  const halves = Math.round(Math.min(Math.max(n, 0), 502.5) / 2.5); // in 2.5-lb steps
  const base = Math.floor(halves / 2) * 5;
  return { base: base.toString(), small: halves % 2 === 1 };
};

// The set the wheels show when seeded from these defaults.
const seededValue = (reps, weight) => {
  const w = splitWeight(weight);
  return { reps: Number(reps), weight: Number(w.base) + (w.small ? 2.5 : 0) };
};

/** Reps/weight wheels. Uncontrolled: remount (key) to re-seed from new defaults. */
function SetWheels({ defaultReps, defaultWeight, onChange }) {
  const initial = splitWeight(defaultWeight);
  const [reps, setReps] = useState(String(defaultReps));
  const [base, setBase] = useState(initial.base);
  const [small, setSmall] = useState(initial.small);

  const report = (next) => {
    const v = { reps, base, small, ...next };
    onChange({ reps: Number(v.reps), weight: Number(v.base) + (v.small ? 2.5 : 0) });
  };

  return (
    <div className="flex gap-4">
      <div className="flex-1">
        <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Reps
        </label>
        <div className="rounded-lg border bg-background">
          <WheelPickerWrapper className="w-full">
            <WheelPicker
              options={repOptions}
              defaultValue={reps}
              onValueChange={(v) => { setReps(v); report({ reps: v }); }}
              infinite={false}
            />
          </WheelPickerWrapper>
        </div>
      </div>
      <div className="flex-1">
        <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Weight (lb)
        </label>
        <div className="relative overflow-hidden rounded-lg border bg-background">
          <WheelPickerWrapper className="w-full border-0 rounded-b-none">
            <WheelPicker
              options={weightOptions}
              defaultValue={base}
              onValueChange={(v) => { setBase(v); report({ base: v }); }}
              infinite={false}
            />
          </WheelPickerWrapper>
          <div className="pointer-events-none absolute inset-x-0 bottom-0">
            <div className="h-6 bg-gradient-to-t from-background/95 to-transparent" />
            <SwitchPrimitives.Root
              checked={small}
              onCheckedChange={(v) => { setSmall(v); report({ small: v }); }}
              aria-label="Add 2.5 lb"
              className="pointer-events-auto absolute inset-x-0 bottom-0 h-6 border-t border-border bg-background/95 backdrop-blur-sm
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
              transition-[background-color,box-shadow] duration-300 ease-[cubic-bezier(.2,.7,.2,1)]"
            >
              <SwitchPrimitives.Thumb
                className="absolute top-0 left-0 h-full w-1/2 rounded-none flex items-center justify-center gap-1 font-medium text-sm num
                transition-[transform,background-color,box-shadow] duration-300 ease-[cubic-bezier(.2,.7,.2,1)]
                data-[state=checked]:translate-x-full data-[state=unchecked]:translate-x-0
                data-[state=checked]:bg-primary data-[state=unchecked]:bg-muted
                data-[state=checked]:text-primary-foreground data-[state=unchecked]:text-foreground shadow-sm"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                2.5
              </SwitchPrimitives.Thumb>
            </SwitchPrimitives.Root>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExerciseScreen({
  exercise,
  sets,
  targetSets = null,
  onLogSet,
  onRemoveSet,
  onRestoreSet,
  onDone,
  onBack,
  restTimerStart = null,
  lastSessionLine = null,
  historySessions = [],
  historyLoading = false,
  historyError = false,
  defaultReps = "10",
  defaultWeight = "45",
}) {
  const setNumber = sets.length + 1;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [value, setValue] = useState(() => seededValue(defaultReps, defaultWeight));

  // Wheels re-seed after each log/delete; keep `value` in step with what they show.
  const wheelsKey = `${sets.length}:${defaultReps}:${defaultWeight}`;
  const [seededKey, setSeededKey] = useState(wheelsKey);
  if (seededKey !== wheelsKey) {
    setSeededKey(wheelsKey);
    setValue(seededValue(defaultReps, defaultWeight));
  }

  // Guard double taps: one log per distinct set list.
  const setsMarker = sets.map((s) => s.id).join(",");
  const loggedForRef = useRef(null);

  // An Undo must not outlive this screen (it would restore into another exercise).
  const undoRef = useRef(null);
  useEffect(() => () => undoRef.current?.dismiss(), []);

  const subtitle = targetSets && setNumber <= targetSets
    ? `Set ${setNumber} of ${targetSets}`
    : `Set ${setNumber}`;

  const handleLog = () => {
    if (!value.reps || Number.isNaN(value.weight)) return;
    if (loggedForRef.current === setsMarker) return;
    loggedForRef.current = setsMarker;
    onLogSet({ reps: value.reps, weight: value.weight });
  };

  const handleRemove = (index) => {
    const removed = sets[index];
    if (!removed) return;
    onRemoveSet(index);
    undoRef.current = undoToast({
      title: `Set ${index + 1} deleted`,
      description: `${removed.reps} × ${removed.weight} lb`,
      onUndo: () => onRestoreSet(removed, index),
    });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar
        title={exercise?.name || "Exercise"}
        subtitle={subtitle}
        onBack={onBack}
        backLabel="Back to workout"
      />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-4">
        {sets.length > 0 && (
          <ol className="divide-y rounded-lg border bg-card" aria-label="Logged sets">
            {sets.map((set, index) => (
              <li key={set.id ?? index} className="animate-in fade-in slide-in-from-top-1 duration-200">
                <SwipeableRow onDelete={() => handleRemove(index)} actionLabel="Delete">
                  <div className="flex min-h-[44px] items-center gap-3 bg-card py-1 pl-4 pr-1">
                    <span className="w-5 text-sm text-muted-foreground num">{index + 1}</span>
                    <span className="flex-1 font-medium num" data-testid="logged-set">
                      {set.reps} × {set.weight} lb
                    </span>
                    <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11 text-muted-foreground hover:text-destructive"
                      aria-label={`Delete set ${index + 1}`}
                      onClick={(e) => { e.stopPropagation(); handleRemove(index); }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </SwipeableRow>
              </li>
            ))}
          </ol>
        )}

        <div className="mt-auto space-y-3">
          <SetWheels
            key={wheelsKey}
            defaultReps={defaultReps}
            defaultWeight={defaultWeight}
            onChange={setValue}
          />
          {lastSessionLine && (
            <p className="text-center text-sm text-muted-foreground num" data-testid="last-session-line">
              {lastSessionLine}
            </p>
          )}
        </div>
      </main>

      <BottomActionBar
        primary={
          <Button className="h-12 rounded-xl text-base" onClick={handleLog}>
            Log set {setNumber}
          </Button>
        }
        secondary={
          <Button variant="outline" className="h-12 rounded-xl px-5" onClick={onDone}>
            Done
          </Button>
        }
      >
        <div className="flex items-center justify-between gap-2">
          <RestTimer startTime={restTimerStart} />
          <Button
            variant="ghost"
            size="sm"
            className="h-11"
            onClick={() => setHistoryOpen(true)}
          >
            <History className="h-4 w-4" />
            History
          </Button>
        </div>
      </BottomActionBar>

      <ExerciseHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        exerciseName={exercise?.name}
        sessions={historySessions}
        loading={historyLoading}
        error={historyError}
      />
    </div>
  );
}

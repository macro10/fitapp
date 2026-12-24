// Merged exercise screen: header with the short lift name + set progress, the "Last time" card (opens History),
// logged sets list (tap to edit), the reps and weight wheels with one "More" button under them (ExerciseMoreSheet:
// weight step, typed weight, other unit, superset), and a sticky bottom bar (rest timer once a set exists, "Log set N" / "Update set N", Done / Cancel edit).
import { useEffect, useRef, useState } from "react";
import { Check, Pencil, Settings2, X } from "lucide-react";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";
import { LinkCard } from "../ui/link-card";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { SwipeableRow } from "../ui/swipeable-row";
import { undoToast } from "../ui/undo-toast";
import { WheelPicker, WheelPickerWrapper } from "../ui/wheel-picker";
import { RestTimer } from "./RestTimer";
import { ExerciseHistoryDialog } from "./ExerciseHistoryDialog";
import { ExerciseMoreSheet } from "./ExerciseMoreSheet";
import { useSheetState } from "../../contexts/NavigationContext";
import { cn } from "../../lib/utils";
import {
  MAX_REPS,
  clampReps,
  defaultStep,
  defaultWeight as unitDefaultWeight,
  lastSetLabel,
  maxWeight,
  snapWeight,
  stepFor,
  weightSteps,
} from "../../utils/setEntry";
import { formatSet, isBodyweight, rowFromSets } from "../../utils/setLoad";
import { toDateKey } from "../../utils/bodyWeight";
import { setPrKinds } from "../../utils/livePr";
import PrMark from "../ui/pr-mark";
import { HowToButton } from "../exercises/HowTo";
import { WeighInCard } from "./WeighInCard";
import { WEIGHT_UNITS, formatWeight, normalizeUnit, weightFieldLabel } from "../../utils/weight";
import { formatShortDate } from "../../utils/formatDate";
import { shortLiftName } from "../../utils/shortNames";
import { lastTimeSummary } from "../../utils/sessionHistory";

const fmt = (n) => String(Number(n));
const options = (count, step, start = 0) =>
  Array.from({ length: count }, (_, i) => {
    const v = fmt(start + i * step);
    return { label: v, value: v };
  });

// Taller rows than the library default (30px): bigger tap/scroll targets, wheels fill the screen.
const WHEEL_ITEM_HEIGHT = 40;

const repOptions = options(MAX_REPS, 1, 1); // 1–30
// "lb:2.5" → wheel options 0–max for that unit and step
const weightOptionsByStep = Object.fromEntries(
  WEIGHT_UNITS.flatMap((unit) =>
    weightSteps(unit).map((step) => [`${unit}:${step}`, options(maxWeight(unit) / step + 1, step)]))
);

// The set the wheels show for these defaults (snapped to what the wheels can display in `unit`).
const seededValue = (reps, weight, unit, fallbackWeight) => ({
  reps: clampReps(reps) ?? 10,
  weight: snapWeight(weight, undefined, unit) ?? fallbackWeight,
});

// A Bodyweight Exercise's wheel holds the added weight (0 = body weight alone).
const fieldLabel = (unit, bodyweight) => (bodyweight ? `Added weight (${unit})` : weightFieldLabel(unit));

const Label = ({ children, ...props }) => (
  <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-muted-foreground" {...props}>
    {children}
  </span>
);

/** Reps + weight wheels (controlled). The weight wheel's step is the More sheet's step choice (per `unit`). */
function SetWheels({ value, step, unit, label, onChange, onWeightChange }) {
  return (
    <div className="flex gap-4">
      <div className="flex-1">
        <Label id="reps-label">Reps</Label>
        <div className="rounded-lg border bg-background" aria-labelledby="reps-label">
          <WheelPickerWrapper className="w-full">
            <WheelPicker
              options={repOptions}
              value={fmt(value.reps)}
              onValueChange={(v) => onChange({ ...value, reps: Number(v) })}
              infinite={false}
              optionItemHeight={WHEEL_ITEM_HEIGHT}
            />
          </WheelPickerWrapper>
        </div>
      </div>
      <div className="flex-1">
        {/* the wheel itself says nothing to a screen reader: its label carries the weight it holds */}
        <Label id="weight-label">
          {label} <span className="sr-only" data-testid="weight-value">{fmt(value.weight)}</span>
        </Label>
        <div className="rounded-lg border bg-background" aria-labelledby="weight-label" data-testid="weight-wheel">
          <WheelPickerWrapper className="w-full">
            <WheelPicker
              options={weightOptionsByStep[`${unit}:${step}`]}
              value={fmt(value.weight)}
              onValueChange={(v) => onWeightChange(Number(v))}
              infinite={false}
              optionItemHeight={WHEEL_ITEM_HEIGHT}
            />
          </WheelPickerWrapper>
        </div>
      </div>
    </div>
  );
}

/** In a superset: its members ("Superset  Bench · Row", current one stronger, finished struck through). Only a marker:
 * switching, finishing and adding members are in the More sheet. */
function SupersetMarker({ members, active, finished = [] }) {
  if (members.length < 2) return null;
  return (
    <div className="-mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground" data-testid="superset-strip">
      <span aria-hidden="true" className="text-xs font-medium uppercase tracking-wide">Superset</span>
      <ol aria-label="Superset" className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
        {members.map((m, i) => (
          <li key={m?.id ?? i} className="flex min-w-0 items-baseline gap-1.5">
            {i > 0 && <span aria-hidden="true">·</span>}
            <span
              aria-current={i === active ? "step" : undefined}
              className={cn("min-w-0 [overflow-wrap:anywhere]", i === active && "font-medium text-foreground", finished[i] && "line-through opacity-60")}
            >
              {shortLiftName(m) || "Exercise"}
              {finished[i] && <span className="sr-only"> (finished)</span>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * What the last session of this exercise was, at the top of the screen; the whole card opens the History sheet.
 * Sets of one weight are reps pills beside the weight, mixed weights one compact line. `failed`: the history
 * didn't load (the sheet has the Retry).
 */
function LastTimeCard({ summary, failed, onOpen }) {
  const spoken = failed ? "couldn't load" : summary.spoken;
  return (
    <LinkCard
      onOpen={onOpen}
      aria-label={`Last time: ${spoken}. History`}
      className="px-4 py-2"
      linkClassName="font-normal"
      title={
        <span className="flex min-h-[40px] flex-wrap items-center gap-x-2 gap-y-1.5" data-testid="last-time">
          <span className="mr-1 text-sm text-muted-foreground">Last time</span>
          {failed ? (
            <span className="text-sm text-muted-foreground">Couldn't load</span>
          ) : summary.reps ? (
            <>
              {summary.reps.map((reps, i) => (
                <span key={i} data-testid="last-time-rep" className="min-w-[30px] rounded-lg bg-muted px-2 py-1 text-center text-[15px] font-semibold num">
                  {reps}
                </span>
              ))}
              {summary.weight && <span className="text-[15px] font-medium num">{summary.weight}</span>}
            </>
          ) : (
            <span className="text-[15px] font-medium num">{summary.line}</span>
          )}
        </span>
      }
    />
  );
}

export function ExerciseScreen({
  exercise,
  sets,
  targetSets = null,
  onLogSet,
  firstSetHint = false, // the user has never logged a set: the empty state says how
  onUpdateSet,
  onRemoveSet,
  onRestoreSet,
  onDone,
  onBack,
  onOpenDetails,
  // Bodyweight Exercise: the Body Weight Entry the sets count (on/before today) and the link to edit it
  bodyWeightEntry = null,
  onOpenBodyWeight,
  // Bodyweight Exercise with no entry on/before today: { unit, initialWeight, onSave(weight), onSkip }
  weighIn = null,
  showRestTimer = true,
  restTimerStart = null,
  lastSession = null,
  historySessions = [],
  // Records endpoint PRs of this exercise (History sheet marks), null = none
  historyPrs = null,
  // Live PR bests of this exercise (utils/livePr.js), null = no marks
  liveBests = null,
  historyLoading = false,
  historyError = false,
  onRetryHistory,
  defaultReps = "10",
  defaultWeight,
  // Weight Unit the sets are entered in (wheel steps/defaults follow it)
  unit: unitProp = "lb",
  members = [],
  activeMember = 0,
  finishedMembers = [],
  onSelectMember,
  onFinishMember,
  onMemberPressEnd,
  onAddSuperset,
  // Holder for the delete Undo, owned by the caller when it outlives this screen (superset
  // members remount it); otherwise the Undo is dismissed when the screen unmounts.
  undoRef: sharedUndoRef = null,
}) {
  const setNumber = sets.length + 1;
  const [historyOpen, setHistoryOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useSheetState("logger-more");
  const unit = normalizeUnit(unitProp);
  const bodyweight = isBodyweight(exercise);
  const startWeight = bodyweight ? 0 : unitDefaultWeight(unit);
  const seed = seededValue(defaultReps ?? "10", defaultWeight ?? String(startWeight), unit, startWeight);
  const asRow = (set) => rowFromSets([set], unit, bodyweight ? bodyWeightEntry : null);
  const lastTime = lastSession ? lastTimeSummary(lastSession, unit, exercise) : null;
  const historyFailed = !lastTime && historyError && !historyLoading;
  const weighInShown = !!(bodyweight && weighIn && !bodyWeightEntry);
  const [value, setValue] = useState(seed);
  const [step, setStep] = useState(() => stepFor(seed.weight, defaultStep(unit), unit));
  // True once the user changed the wheels for the next set; a late prefill
  // (history loading) or a delete/undo must not overwrite their values.
  const [dirty, setDirty] = useState(false);
  const changeValue = (v) => {
    if (v.reps === value.reps && v.weight === value.weight) return;
    setValue(v);
    if (!editing) setDirty(true);
  };

  // A weight off the wheel's grid (typed) switches the step to one that shows it; a new step snaps the weight onto it.
  const changeWeight = (w) => {
    if (w % step !== 0) setStep(stepFor(w, step, unit));
    changeValue({ ...value, weight: w });
  };
  // `w`: the weight the step applies to (More passes one still being typed)
  const chooseStep = (s, w = value.weight) => {
    setStep(s);
    changeValue({ ...value, weight: w % s !== 0 ? snapWeight(w, s, unit) : w });
  };

  // Editing a logged set: tracked by id so deletes/undos elsewhere can't retarget it.
  const [editingId, setEditingId] = useState(null);
  const editingIndex = editingId == null ? -1 : sets.findIndex((s) => s.id === editingId);
  const editing = editingIndex >= 0;

  const loadValue = (v) => {
    setValue(v);
    setStep((s) => stepFor(v.weight, s, unit));
    setDirty(false);
  };

  // Wheels re-seed for the next set after each log, and when the prefill changes
  // while untouched; never while editing.
  const wheelsKey = `${sets.length}:${defaultReps}:${defaultWeight}`;
  const [seeded, setSeeded] = useState({ key: wheelsKey, count: sets.length });
  if (seeded.key !== wheelsKey) {
    const logged = sets.length > seeded.count;
    setSeeded({ key: wheelsKey, count: sets.length });
    if (!editing && (logged || !dirty)) loadValue(seed);
  }
  // The edited set disappeared (deleted): drop back to logging the next set.
  if (editingId != null && !editing) {
    setEditingId(null);
    loadValue(seed);
  }

  // Guard double taps: one log per distinct set list; ignore a Log right after an Update.
  const setsMarker = sets.map((s) => s.id).join(",");
  const loggedForRef = useRef(null);
  const updatedAtRef = useRef(0);

  // An Undo must not outlive this screen (it would restore into another exercise).
  const ownUndoRef = useRef(null);
  const undoRef = sharedUndoRef ?? ownUndoRef;
  useEffect(() => () => ownUndoRef.current?.dismiss(), []);

  const subtitle = editing
    ? `Editing set ${editingIndex + 1}`
    : targetSets && setNumber <= targetSets
      ? `Set ${setNumber} of ${targetSets}`
      : `Set ${setNumber}`;

  const valid = value.reps && Number.isFinite(value.weight);

  const handleLog = () => {
    if (!valid) return;
    if (loggedForRef.current === setsMarker) return;
    if (Date.now() - updatedAtRef.current < 400) return;
    loggedForRef.current = setsMarker;
    onLogSet({ reps: value.reps, weight: value.weight });
  };

  const startEdit = (set) => {
    if (set.id === editingId) return;
    setEditingId(set.id);
    loadValue({ reps: clampReps(set.reps) ?? 10, weight: snapWeight(set.weight, undefined, unit) ?? startWeight });
  };

  const cancelEdit = () => {
    setEditingId(null);
    loadValue(seed);
  };

  const handleUpdate = () => {
    if (!valid || !editing) return;
    onUpdateSet(editingId, { reps: value.reps, weight: value.weight });
    updatedAtRef.current = Date.now();
    cancelEdit();
  };

  const handleRemove = (index) => {
    const removed = sets[index];
    if (!removed) return;
    onRemoveSet(index);
    loggedForRef.current = null; // the list may return to a pre-log state
    undoRef.current = undoToast({
      title: `Set ${index + 1} deleted`,
      description: formatSet(exercise, asRow(removed), 0, unit),
      onUndo: () => onRestoreSet(removed, index),
    });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar
        title={shortLiftName(exercise) || "Exercise"}
        titleName={exercise?.name}
        subtitle={subtitle}
        onBack={onBack}
        backLabel="Back to workout"
        onTitleClick={onOpenDetails}
        right={<HowToButton exercise={exercise} />}
      />

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-4 py-4">
        <SupersetMarker members={members} active={activeMember} finished={finishedMembers} />
        {lastTime || historyFailed ? (
          <LastTimeCard summary={lastTime} failed={historyFailed} onOpen={() => setHistoryOpen(true)} />
        ) : sets.length === 0 && historyLoading && !firstSetHint && !weighInShown && (
          // the card's place while the history loads, so its answer doesn't move the wheels;
          // given up once the exercise is known as never done, or when the hint or the weigh-in card shows
          <div className="min-h-[3.625rem]" aria-hidden="true" data-testid="last-time-slot" />
        )}
        {weighInShown && <WeighInCard key={`${weighIn.unit}:${weighIn.initialWeight}`} {...weighIn} />}
        {sets.length > 0 && (
          <ol className="divide-y rounded-lg border bg-card" aria-label="Logged sets">
            {sets.map((set, index) => {
              // the Last time card already says it (each fact once per screen)
              const last = lastTime ? null : lastSetLabel(lastSession, index, unit, exercise);
              const isEditing = set.id === editingId;
              return (
                <li key={set.id ?? index} className="animate-in fade-in slide-in-from-top-1 duration-200">
                  <SwipeableRow onDelete={() => handleRemove(index)} actionLabel="Delete">
                    <div
                      className={cn(
                        "flex min-h-[44px] items-center gap-1 bg-card pr-1 transition-colors",
                        isEditing && "bg-primary/10"
                      )}
                    >
                      <button
                        type="button"
                        aria-label={`Edit set ${index + 1}`}
                        aria-pressed={isEditing}
                        onClick={() => startEdit(set)}
                        className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 py-1 pl-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <span className="w-5 text-sm text-muted-foreground num">{index + 1}</span>
                        <span className="font-medium num" data-testid="logged-set">
                          {formatSet(exercise, asRow(set), 0, unit)}
                        </span>
                        {setPrKinds(exercise, asRow(set), 0, liveBests).length > 0 && (
                          <span role="img" aria-label="Personal record" className="inline-flex shrink-0 items-center" data-testid="live-pr">
                            <PrMark label="PR" className="text-xs" />
                          </span>
                        )}
                        {last && (
                          <span className="truncate text-xs text-muted-foreground num" data-testid="last-set">
                            ({last})
                          </span>
                        )}
                        <span className="ml-auto pr-2">
                          {isEditing
                            ? <Pencil className="h-4 w-4 text-primary" aria-hidden="true" />
                            : <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
                        </span>
                      </button>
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
              );
            })}
          </ol>
        )}
        {sets.length === 0 && firstSetHint && (
          <p className="text-center text-sm text-muted-foreground" data-testid="first-set-hint">
            Dial in reps and weight, then tap <span className="font-medium text-foreground">Log set 1</span>.
          </p>
        )}

        <div className={cn("space-y-3", sets.length > 0 && "mt-auto")}>
          <SetWheels
            value={value}
            step={step}
            unit={unit}
            label={fieldLabel(unit, bodyweight)}
            onChange={changeValue}
            onWeightChange={changeWeight}
          />
          <div className="flex justify-center">
            <Button variant="outline" className="h-11 gap-2 rounded-full px-5" aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
              <Settings2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              More
            </Button>
          </div>
          {bodyweight && bodyWeightEntry && (
            <p className="text-center text-sm text-muted-foreground num">
              <button
                type="button"
                data-testid="body-weight-used"
                onClick={onOpenBodyWeight}
                className="rounded underline decoration-dotted underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Using {formatWeight(bodyWeightEntry.weight, unit, normalizeUnit(bodyWeightEntry.weight_unit))}
                {bodyWeightEntry.date === toDateKey()
                  ? " (Today)"
                  : formatShortDate(bodyWeightEntry.date) ? ` (${formatShortDate(bodyWeightEntry.date)})` : ""}
              </button>
            </p>
          )}
        </div>
      </main>

      <BottomActionBar
        primary={
          editing ? (
            <Button className="h-12 rounded-xl text-base" onClick={handleUpdate}>
              Update set {editingIndex + 1}
            </Button>
          ) : (
            <Button className="h-12 rounded-xl text-base" onClick={handleLog}>
              Log set {setNumber}
            </Button>
          )
        }
        secondary={
          editing ? (
            <Button variant="outline" className="h-12 rounded-xl px-5" aria-label="Cancel edit" onClick={cancelEdit}>
              Cancel
            </Button>
          ) : (
            <Button variant="outline" className="h-12 rounded-xl px-5" onClick={onDone}>
              Done
            </Button>
          )
        }
      >
        {showRestTimer && restTimerStart != null && <RestTimer startTime={restTimerStart} />}
      </BottomActionBar>

      <ExerciseMoreSheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        weight={value.weight}
        step={step}
        unit={unit}
        label={fieldLabel(unit, bodyweight)}
        onWeightChange={changeWeight}
        onStepChange={chooseStep}
        members={members}
        active={activeMember}
        finished={finishedMembers}
        onSelect={onSelectMember}
        onFinish={onFinishMember}
        onPressEnd={onMemberPressEnd}
        onAdd={onAddSuperset}
      />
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

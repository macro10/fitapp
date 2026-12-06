import { useEffect, useRef, useState } from "react";
import { ExerciseScreen } from "./ExerciseScreen";
import { WorkoutExerciseList } from "./WorkoutExerciseList";
import { CancelWorkoutDialog } from "./CancelWorkoutDialog";
import { STEPS } from '../../constants/workout';

// Import custom hooks
import { useWorkoutLogger } from '../../hooks/useWorkoutLogger';
import { useExerciseLogger } from '../../hooks/useExerciseLogger';
import { useCancelWorkout } from '../../hooks/useCancelWorkout';
import { useNavigate, useLocation, useParams, Navigate } from 'react-router-dom';
import { useAuth } from "../../contexts/AuthContext";
import { useExercises } from "../../contexts/ExerciseContext";
import useExerciseHistory from '../../hooks/useExerciseHistory';
import useExerciseSessionHistory from '../../hooks/useExerciseSessionHistory';
import { prefillSet } from '../../utils/setEntry';

import { DEFAULT_WORKOUT_NAME, getDraft, isDraftEmpty } from '../../utils/workoutDrafts';
import { exerciseVolume, formatVolume } from '../../utils/workoutDetail';
import { formatElapsed, formatSetSummary, setsVolume } from '../../utils/workoutSummary';

// UI Component imports
import { Button } from "../ui/button";
import { Alert, AlertDescription } from "../ui/alert";
import { TopBar } from "../ui/top-bar";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { ActionMenu } from "../ui/action-menu";
import { undoToast } from "../ui/undo-toast";
import { toast } from "../../hooks/use-toast";

import { Loader2, Plus, RotateCcw, Trash2Icon } from "lucide-react";

// Current time, re-rendering every second (drives the elapsed clock).
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export default function WorkoutLoggerPage() {
  const { draftId } = useParams();
  if (!draftId) return <Navigate to="/" replace />;
  // Remount per draft so all state is reloaded from that draft
  return <WorkoutLogger key={draftId} draftId={draftId} />;
}

function WorkoutLogger({ draftId }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const {
    exercises,
    exerciseMap,
    error: exercisesError,
    loadExercises,
  } = useExercises();

  const {
    workoutExercises,
    workoutName,
    templateName,
    setWorkoutName,
    initialCurrentExercise,
    setCurrentExerciseState,
    restTimerStart,
    setRestTimerStart,
    error,
    addExerciseToWorkout,
    removeExerciseAtIndex,
    insertExerciseAt,
    queue,
    removeQueuedAtIndex,
    insertQueuedAt,
    startedAt,
    handleFinishWorkout,
    clearWorkout,
    isSaving,
    keepDraft,
  } = useWorkoutLogger(draftId);

  const {
    currentExercise,
    sets,
    step,
    targetSets,
    members,
    activeMember,
    isSuperset,
    returnIndex,
    returnEntry,
    adjustReturnIndex,
    handleExerciseSelect,
    addMember,
    handleSetComplete,
    updateSet,
    removeSetAtIndex,
    insertSetAt,
    resetExerciseState,
    setStep
  } = useExerciseLogger(initialCurrentExercise, setCurrentExerciseState);

  // Sets logged on the exercise being logged (every member's, for a superset).
  const loggedSetCount = members.reduce((n, m) => n + m.sets.length, 0);

  const hasUnsavedWork = workoutExercises.length > 0 || queue.length > 0 ||
    loggedSetCount > 0 || 
    (workoutName !== DEFAULT_WORKOUT_NAME && workoutName !== templateName);

  const handleCancelConfirm = () => {
    clearWorkout();
    resetExerciseState();
    navigate("/");
  };

  const {
    showCancelDialog,
    setShowCancelDialog,
    handleCancelWorkout
  } = useCancelWorkout(hasUnsavedWork, handleCancelConfirm);

  const { getExerciseDefaults } = useExerciseHistory();
  const { sessions: historySessions, loading: historyLoading, error: historyError, lastSessionLine } = useExerciseSessionHistory(currentExercise?.id);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    // Load exercises from context (cache + revalidate)
    loadExercises().catch(() => {});
  }, [user, navigate, loadExercises]);

  // An exercise (or superset) stepped out of (←) with sets logged; resumable from the workout screen.
  const inProgress = currentExercise && loggedSetCount > 0 ? currentExercise : null;
  const isMember = (id) => members.some((m) => m.exercise?.id === id);

  // The in-progress exercise shows in its own row, not again in the queue.
  const visibleQueue = queue
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !inProgress || !isMember(item.exercise?.id));

  // What Done/Finish saves: the exercise, or for a superset its members with sets (in order).
  const toExerciseData = () => {
    const data = members
      .filter((m) => m.sets.length > 0)
      .map((m) => ({
        exercise: m.exercise.id,
        sets: m.sets.length,
        reps_per_set: m.sets.map((s) => s.reps),
        weights_per_set: m.sets.map((s) => s.weight),
      }));
    if (isSuperset) return data;
    // a reopened superset member goes back into its superset
    return data[0] && returnEntry?.superset_group != null
      ? { ...data[0], superset_group: returnEntry.superset_group }
      : data[0];
  };
  const entryCount = () => members.filter((m) => m.sets.length > 0).length;

  // Open the exercise screen for `exercise`. Re-opening the in-progress one resumes it;
  // starting a different one first completes the in-progress one so its sets aren't lost.
  const startExercise = (exercise) => {
    if (inProgress && isMember(exercise.id)) {
      setStep(STEPS.LOG_SETS);
      return;
    }
    if (inProgress) addExerciseToWorkout(toExerciseData(), returnIndex);
    resetExerciseState();
    const target = queue.find((q) => q.exercise?.id === exercise.id)?.target_sets ?? null;
    setRestTimerStart(null); // timer starts at this exercise's first set
    handleExerciseSelect(exercise, target);
  };
  const startExerciseRef = useRef(startExercise);
  startExerciseRef.current = startExercise;

  // A superset partner picked in the selector joins the exercise being logged.
  const addPartner = (exercise) => {
    if (!currentExercise) return startExercise(exercise);
    const target = queue.find((q) => q.exercise?.id === exercise.id)?.target_sets ?? null;
    addMember(exercise, target);
  };
  const addPartnerRef = useRef(addPartner);
  addPartnerRef.current = addPartner;

  useEffect(() => {
    if (location.state?.selectedExercise) {
      startExerciseRef.current(location.state.selectedExercise);
      navigate(location.pathname, { replace: true, state: {} });
    } else if (location.state?.supersetPartner) {
      addPartnerRef.current(location.state.supersetPartner);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, navigate]);

  // A set-delete Undo spans superset members (the screen remounts per member; Undo restores
  // into the member it came from) but ends when the exercise screen is left.
  const undoSetRef = useRef(null);
  const onExerciseScreen = step === STEPS.LOG_SETS && !!currentExercise;
  useEffect(() => {
    if (!onExerciseScreen) undoSetRef.current?.dismiss();
  }, [onExerciseScreen]);
  useEffect(() => () => undoSetRef.current?.dismiss(), []);

  // "+ Superset": pick a partner, hiding exercises already in this superset.
  const openSupersetPicker = () => {
    const exclude = members.map((m) => m.exercise?.id).filter((id) => id != null).join(",");
    keepDraft(); // a brand-new draft with no sets yet would otherwise be dropped
    navigate(
      `/workout/exercise-selector?draft=${encodeURIComponent(draftId)}&superset=1&exclude=${encodeURIComponent(exclude)}`
    );
  };

  // Reopen a completed exercise to amend it: it moves back into the exercise screen with its
  // sets and returns to the same list position on Done.
  const openCompleted = (index) => {
    const entry = workoutExercises[index];
    const exercise = entry && exerciseMap?.[entry.exercise];
    if (!exercise) return; // rows can't be opened until exercises have loaded
    let at = index;
    if (inProgress) {
      addExerciseToWorkout(toExerciseData(), returnIndex);
      if (returnIndex != null && returnIndex <= index) at += entryCount(); // it lands before this one
    }
    removeExerciseAtIndex(at);
    resetExerciseState();
    setRestTimerStart(null);
    const n = entry.sets ?? (entry.reps_per_set || []).length;
    const loggedSets = Array.from({ length: n }, (_, i) => ({
      reps: entry.reps_per_set?.[i] ?? 0,
      weight: entry.weights_per_set?.[i] ?? 0,
    }));
    handleExerciseSelect(exercise, null, { sets: loggedSets, returnIndex: at, returnEntry: entry });
  };

  // A reopened exercise left with zero sets is removed from the workout, with Undo.
  const closeEmptyExercise = () => {
    if (returnEntry && returnIndex != null) {
      const entry = returnEntry;
      const index = returnIndex;
      undoToast({
        title: `${currentExercise?.name ?? "Exercise"} removed`,
        onUndo: () => insertExerciseAt(entry, index),
      });
    }
    resetExerciseState();
  };

  // Done: add the exercise to the workout (nothing if no sets) and return to the workout.
  // A superset closes as a whole: members without sets are dropped, and a lone survivor
  // is saved as a plain exercise.
  const handleExerciseDone = () => {
    if (loggedSetCount === 0) return closeEmptyExercise();
    addExerciseToWorkout(toExerciseData(), returnIndex);
    resetExerciseState();
  };

  // ←: back to the workout, keeping any logged sets in progress.
  const handleExerciseBack = () => {
    if (loggedSetCount === 0) closeEmptyExercise();
    else setStep(STEPS.SELECT_EXERCISE);
  };

  // A superset moves on to the next member after each log; a second tap of a double tap
  // would land on that member, so a log right after another is ignored there.
  const lastLogAtRef = useRef(0);
  const handleLogSet = (set) => {
    const now = Date.now();
    if (isSuperset && now - lastLogAtRef.current < 400) return;
    lastLogAtRef.current = now;
    handleSetComplete(set);
    setRestTimerStart(now);
  };

  // Wheel prefill for the next set: last session's same-index set → its last set →
  // this session's last set / history defaults.
  const wheelDefaults = () => {
    const fallback = sets.length > 0
      ? { defaultReps: String(sets[sets.length - 1].reps), defaultWeight: String(sets[sets.length - 1].weight) }
      : getExerciseDefaults(currentExercise.id);
    const p = prefillSet(historySessions[0], sets.length, {
      reps: Number(fallback.defaultReps),
      weight: Number(fallback.defaultWeight),
    });
    return { defaultReps: String(p.reps), defaultWeight: String(p.weight) };
  };

  if (step === STEPS.LOG_SETS && currentExercise) {
    return (
      <ExerciseScreen
        // fresh screen state (wheels, edit, Undo) per superset member
        key={currentExercise.id}
        exercise={currentExercise}
        members={members.map((m) => m.exercise)}
        activeMember={activeMember}
        onAddSuperset={openSupersetPicker}
        undoRef={undoSetRef}
        sets={sets}
        targetSets={targetSets}
        onLogSet={handleLogSet}
        onUpdateSet={updateSet}
        onRemoveSet={removeSetAtIndex}
        onRestoreSet={(set, index) => insertSetAt(set, index, currentExercise.id)}
        onDone={handleExerciseDone}
        onBack={handleExerciseBack}
        restTimerStart={restTimerStart}
        lastSessionLine={lastSessionLine}
        historySessions={historySessions}
        lastSession={historySessions[0]}
        historyLoading={historyLoading}
        historyError={historyError}
        {...wheelDefaults()}
      />
    );
  }

  return (
    <WorkoutScreen
      draftId={draftId}
      workoutName={workoutName}
      setWorkoutName={setWorkoutName}
      startedAt={startedAt}
      error={error}
      isSaving={isSaving}
      exercisesReady={exercises?.length > 0}
      namesResolved={exercises?.length > 0 || !!exercisesError}
      exerciseMap={exerciseMap}
      workoutExercises={workoutExercises}
      inProgress={inProgress}
      inProgressName={members.map((m) => m.exercise?.name).join(" · ")}
      inProgressSets={members.flatMap((m) => m.sets)}
      inProgressTarget={isSuperset ? null : targetSets}
      inProgressIndex={returnIndex}
      adjustInProgressIndex={adjustReturnIndex}
      visibleQueue={visibleQueue}
      onOpenCompleted={openCompleted}
      onResume={() => setStep(STEPS.LOG_SETS)}
      onStartQueued={startExercise}
      removeExerciseAtIndex={removeExerciseAtIndex}
      insertExerciseAt={insertExerciseAt}
      removeQueuedAtIndex={removeQueuedAtIndex}
      insertQueuedAt={insertQueuedAt}
      onFinish={() => handleFinishWorkout(inProgress ? toExerciseData() : null, returnIndex)}
      onDiscard={handleCancelWorkout}
      showCancelDialog={showCancelDialog}
      setShowCancelDialog={setShowCancelDialog}
      onDiscardConfirm={handleCancelConfirm}
    />
  );
}

function WorkoutScreen({
  draftId,
  workoutName,
  setWorkoutName,
  startedAt,
  error,
  isSaving,
  exercisesReady,
  namesResolved,
  exerciseMap,
  workoutExercises,
  inProgress,
  inProgressName,
  inProgressSets,
  inProgressTarget,
  inProgressIndex,
  adjustInProgressIndex,
  visibleQueue,
  onOpenCompleted,
  onResume,
  onStartQueued,
  removeExerciseAtIndex,
  insertExerciseAt,
  removeQueuedAtIndex,
  insertQueuedAt,
  onFinish,
  onDiscard,
  showCancelDialog,
  setShowCancelDialog,
  onDiscardConfirm,
}) {
  const navigate = useNavigate();
  const now = useNow();

  // Undo toasts belong to this draft; drop them if the logger goes away.
  const undoRef = useRef(null);
  useEffect(() => () => undoRef.current?.dismiss(), []);

  // ←: home, leaving the draft resumable (empty drafts are just dropped).
  const leaveWorkout = () => {
    const saved = getDraft(draftId); // empty drafts are deleted as soon as they're persisted
    if (saved && !isDraftEmpty(saved)) {
      toast({ title: "Saved as draft", description: "Resume it from Home or Progress." });
    }
    navigate("/");
  };

  const nameOf = (id) => exerciseMap?.[id]?.name ?? (namesResolved ? "Unknown Exercise" : null);

  const removeCompleted = (index) => {
    const entry = workoutExercises[index];
    if (!entry) return;
    // A reopened in-progress exercise sits before workoutExercises[inProgressIndex]; keep it there.
    const wasBefore = inProgress && inProgressIndex != null && index < inProgressIndex;
    removeExerciseAtIndex(index);
    if (wasBefore) adjustInProgressIndex((r) => r - 1);
    undoRef.current = undoToast({
      title: `${nameOf(entry.exercise) ?? "Exercise"} removed`,
      onUndo: () => {
        insertExerciseAt(entry, index);
        adjustInProgressIndex((r) => (index < r || (index === r && wasBefore) ? r + 1 : r));
      },
    });
  };

  const skipQueued = (queueIndex) => {
    const item = visibleQueue.find((q) => q.index === queueIndex)?.item;
    if (!item) return;
    removeQueuedAtIndex(queueIndex);
    undoRef.current = undoToast({
      title: `${item.exercise?.name ?? "Exercise"} skipped`,
      onUndo: () => insertQueuedAt(item, queueIndex),
    });
  };

  const doneRows = workoutExercises.map((entry, index) => ({
    key: entry.id ?? `done-${index}`,
    state: "done",
    name: nameOf(entry.exercise),
    detail: formatSetSummary(entry.reps_per_set, entry.weights_per_set, entry.sets),
    volume: `${formatVolume(exerciseVolume(entry))} lb`,
    onOpen: exerciseMap?.[entry.exercise] ? () => onOpenCompleted(index) : undefined,
    onRemove: () => removeCompleted(index),
  }));
  const inProgressRow = inProgress && {
    key: "in-progress",
    state: "inProgress",
    name: inProgressName || inProgress.name,
    detail: inProgressTarget
      ? `${inProgressSets.length}/${inProgressTarget} sets`
      : `${inProgressSets.length} ${inProgressSets.length === 1 ? "set" : "sets"}`,
    onOpen: onResume,
  };
  const queuedRows = visibleQueue.map(({ item, index }) => ({
    key: item.id ?? `queued-${index}`,
    state: "queued",
    name: item.exercise?.name || "Unknown Exercise",
    detail: `0/${item.target_sets} sets`,
    onOpen: () => onStartQueued(item.exercise),
    onRemove: () => skipQueued(index),
  }));
  // A reopened completed exercise keeps its place in the list while in progress.
  const rows = [...doneRows];
  if (inProgressRow) {
    const at = inProgressIndex == null ? rows.length : Math.min(inProgressIndex, rows.length);
    rows.splice(at, 0, inProgressRow);
  }
  rows.push(...queuedRows);

  const doneCount = doneRows.length;
  const totalCount = rows.length;
  const totalSets = workoutExercises.reduce((n, e) => n + (e.sets || 0), 0) +
    (inProgress ? inProgressSets.length : 0);
  const volume = workoutExercises.reduce((v, e) => v + exerciseVolume(e), 0) +
    (inProgress ? setsVolume(inProgressSets) : 0);
  const elapsed = formatElapsed(now - new Date(startedAt).getTime());
  const subtitle = totalCount
    ? `${elapsed} · ${doneCount}/${totalCount} done · ${formatVolume(volume)} vol`
    : `${elapsed} · No exercises yet`;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar
        title={workoutName}
        onTitleChange={setWorkoutName}
        titleLabel="Workout name"
        titlePlaceholder={DEFAULT_WORKOUT_NAME}
        subtitle={subtitle}
        onBack={leaveWorkout}
        backLabel="Back to Home"
        className={isSaving ? "pointer-events-none opacity-60" : undefined}
        right={
          <ActionMenu
            label="Workout actions"
            items={[{ label: "Discard workout", icon: Trash2Icon, onSelect: onDiscard, destructive: true }]}
          />
        }
      />

      <main
        className={`mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-4 py-4${isSaving ? " pointer-events-none opacity-60" : ""}`}
        aria-busy={isSaving || undefined}
      >
        {error && !isSaving && (
          <Alert variant="destructive" className="flex items-center gap-3">
            <AlertDescription className="flex-1">{error}</AlertDescription>
            <Button
              variant="outline"
              size="sm"
              className="h-11 shrink-0 rounded-xl"
              onClick={onFinish}
              disabled={totalSets === 0 || !exercisesReady}
            >
              <RotateCcw className="h-4 w-4" />
              Retry
            </Button>
          </Alert>
        )}
        <WorkoutExerciseList rows={rows} />
        <Button
          variant="outline"
          className="h-12 w-full rounded-xl"
          onClick={() => navigate(`/workout/exercise-selector?draft=${encodeURIComponent(draftId)}`)}
        >
          <Plus className="h-5 w-5" />
          Add exercise
        </Button>
      </main>

      <BottomActionBar
        primary={
          <Button
            className="h-12 rounded-xl text-base"
            onClick={onFinish}
            disabled={isSaving || totalSets === 0 || !exercisesReady}
            aria-busy={isSaving || undefined}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                Saving workout…
              </>
            ) : (
              "Finish workout"
            )}
          </Button>
        }
      />

      <CancelWorkoutDialog
        open={showCancelDialog}
        onOpenChange={setShowCancelDialog}
        onConfirm={onDiscardConfirm}
      />
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { ExerciseScreen } from "./ExerciseScreen";
import { CompletedExercises } from "./CompletedExercises";
import { QueuedExercises } from "./QueuedExercises";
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

// UI Component imports
import {
  Card,
  CardContent,
  CardHeader,
  CardDescription,
} from "../ui/card";

import { Button } from "../ui/button";
import { Alert, AlertDescription } from "../ui/alert";
import { Input } from "../ui/input";

import {
  X,
  Plus,
  ChevronRight,
  HomeIcon,
  BarChart2Icon,
} from "lucide-react";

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
    loading: exercisesLoading,
    loadExercises,
  } = useExercises();

  const [loading, setLoading] = useState(true);

  const {
    workoutExercises,
    workoutName,
    setWorkoutName,
    initialCurrentExercise,
    setCurrentExerciseState,
    restTimerStart,
    setRestTimerStart,
    error,
    addExerciseToWorkout,
    removeExerciseAtIndex,
    queue,
    removeQueuedAtIndex,
    handleFinishWorkout,
    clearWorkout,
    isSaving,
  } = useWorkoutLogger(draftId);

  const {
    currentExercise,
    sets,
    step,
    targetSets,
    handleExerciseSelect,
    handleSetComplete,
    updateSet,
    removeSetAtIndex,
    insertSetAt,
    resetExerciseState,
    setStep
  } = useExerciseLogger(initialCurrentExercise, setCurrentExerciseState);

  const hasUnsavedWork = workoutExercises.length > 0 || queue.length > 0 ||
    (currentExercise && sets.length > 0) || 
    (workoutName !== "Untitled Workout");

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

  useEffect(() => {
    // local spinner to smooth UI on first mount
    const t = setTimeout(() => setLoading(false), 100);
    return () => clearTimeout(t);
  }, []);

  // An exercise stepped out of (←) with sets logged; resumable from the workout screen.
  const inProgress = currentExercise && sets.length > 0 ? currentExercise : null;

  // The in-progress exercise shows in its own row, not again in the queue.
  const visibleQueue = queue
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !inProgress || item.exercise?.id !== inProgress.id);

  const toExerciseData = () => ({
    exercise: currentExercise.id,
    sets: sets.length,
    reps_per_set: sets.map((s) => s.reps),
    weights_per_set: sets.map((s) => s.weight),
  });

  // Open the exercise screen for `exercise`. Re-opening the in-progress one resumes it;
  // starting a different one first completes the in-progress one so its sets aren't lost.
  const startExercise = (exercise) => {
    if (inProgress && inProgress.id === exercise.id) {
      setStep(STEPS.LOG_SETS);
      return;
    }
    if (inProgress) addExerciseToWorkout(toExerciseData());
    resetExerciseState();
    const target = queue.find((q) => q.exercise?.id === exercise.id)?.target_sets ?? null;
    setRestTimerStart(null); // timer starts at this exercise's first set
    handleExerciseSelect(exercise, target);
  };
  const startExerciseRef = useRef(startExercise);
  startExerciseRef.current = startExercise;

  useEffect(() => {
    if (location.state?.selectedExercise) {
      startExerciseRef.current(location.state.selectedExercise);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, navigate]);

  // Done: add the exercise to the workout (nothing if no sets) and return to the workout.
  const handleExerciseDone = () => {
    if (sets.length > 0) addExerciseToWorkout(toExerciseData());
    resetExerciseState();
  };

  // ←: back to the workout, keeping any logged sets in progress.
  const handleExerciseBack = () => {
    if (sets.length === 0) resetExerciseState();
    else setStep(STEPS.SELECT_EXERCISE);
  };

  const handleLogSet = (set) => {
    handleSetComplete(set);
    setRestTimerStart(Date.now());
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
        exercise={currentExercise}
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
    <div className="min-h-screen pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
      <div className="container mx-auto p-4">
        <div className="max-w-2xl mx-auto">
          {/* Leave without losing the workout: it stays as an in-progress card on Home */}
          <nav className="flex items-center justify-between mb-3" aria-label="Leave workout">
            <Button variant="ghost" size="sm" disabled={isSaving} onClick={() => navigate("/")}>
              <HomeIcon className="h-4 w-4 mr-2" />
              Home
            </Button>
            <Button variant="ghost" size="sm" disabled={isSaving} onClick={() => navigate("/analytics")}>
              <BarChart2Icon className="h-4 w-4 mr-2" />
              Progress
            </Button>
          </nav>
          <Card className="mb-6">
            <CardHeader>
              <div className="flex justify-between items-center gap-3">
                <div className="flex items-center gap-2 flex-grow">
                <Input
                    value={workoutName}
                    onChange={(e) => setWorkoutName(e.target.value)}
                    className="font-bold text-2xl md:text-2xl h-12 border rounded-md focus-visible:ring-1 focus-visible:ring-offset-0"
                    placeholder="Untitled Workout"
                />
                </div>
                <Button
                  variant="ghostDestructive"
                  size="icon"
                  onClick={handleCancelWorkout}
                  title="Discard workout"
                  className="text-muted-foreground hover:text-destructive transition-colors ml-2"
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <CardDescription>
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {error && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-4">
                  <CompletedExercises
                    workoutExercises={workoutExercises}
                    exercises={exercises}
                    loading={loading || exercisesLoading}
                    onRemove={removeExerciseAtIndex}
                  />
                  {inProgress && (
                    <button
                      type="button"
                      onClick={() => setStep(STEPS.LOG_SETS)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-primary/50 bg-card p-4 text-left hover:bg-accent/30 transition-colors"
                      aria-label={`Continue ${inProgress.name}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{inProgress.name}</span>
                        <span className="text-sm text-muted-foreground num">
                          In progress · {sets.length} {sets.length === 1 ? "set" : "sets"}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                    </button>
                  )}
                  <QueuedExercises
                    queue={visibleQueue.map(({ item }) => item)}
                    onStart={startExercise}
                    onSkip={(i) => removeQueuedAtIndex(visibleQueue[i].index)}
                  />
                  <button
                    type="button"
                    onClick={() => navigate(`/workout/exercise-selector?draft=${encodeURIComponent(draftId)}`)}
                    className="w-full flex items-center justify-center p-6 rounded-lg border bg-muted/5 hover:bg-accent/50 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                    aria-label="Add exercise"
                  >
                    <Plus className="h-6 w-6 text-muted-foreground" />
                  </button>
                  {(workoutExercises.length > 0 || inProgress) && (
                    <Button
                      className="w-full h-12 rounded-xl"
                      onClick={() => handleFinishWorkout(inProgress ? toExerciseData() : null)}
                      disabled={loading || exercisesLoading || isSaving || !exercises?.length}
                    >
                      {isSaving ? "Saving..." : "Finish Workout"}
                    </Button>
                  )}
              </div>

            </CardContent>
          </Card>

          <CancelWorkoutDialog
            open={showCancelDialog}
            onOpenChange={setShowCancelDialog}
            onConfirm={handleCancelConfirm}
          />
        </div>
      </div>
    </div>
  );
}
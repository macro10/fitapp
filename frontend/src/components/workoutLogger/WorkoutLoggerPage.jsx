import { useEffect, useState } from "react";
import { ReviewStep } from "./ReviewStep";
import { StepIndicator } from "./StepIndicator";
import { SetLogger } from "./SetLogger";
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

// UI Component imports
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "../ui/card";

import { Button } from "../ui/button";
import { Alert, AlertDescription } from "../ui/alert";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";

import {
  X,
  Plus,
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
    handleExerciseSelect,
    handleSetComplete,
    removeSetAtIndex,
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

  useEffect(() => {
    if (location.state?.selectedExercise) {
      handleExerciseSelect(location.state.selectedExercise);
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, handleExerciseSelect, navigate]);

  const handleExerciseComplete = () => {
    const exerciseData = {
      exercise: currentExercise.id,
      sets: sets.length,
      reps_per_set: sets.map((s) => s.reps),
      weights_per_set: sets.map((s) => s.weight),
    };

    addExerciseToWorkout(exerciseData);
    resetExerciseState();
  };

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

              {currentExercise && (
                <StepIndicator 
                  currentStep={step - 1} 
                  totalSteps={2}
                />
              )}

              {step === STEPS.SELECT_EXERCISE && (
                <div className="space-y-4">
                  <CompletedExercises
                    workoutExercises={workoutExercises}
                    exercises={exercises}
                    loading={loading || exercisesLoading}
                    onRemove={removeExerciseAtIndex}
                  />
                  <QueuedExercises
                    queue={queue}
                    onStart={handleExerciseSelect}
                    onSkip={removeQueuedAtIndex}
                  />
                  <button
                    type="button"
                    onClick={() => navigate(`/workout/exercise-selector?draft=${encodeURIComponent(draftId)}`)}
                    className="w-full flex items-center justify-center p-6 rounded-lg border bg-muted/5 hover:bg-accent/50 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                    aria-label="Add exercise"
                  >
                    <Plus className="h-6 w-6 text-muted-foreground" />
                  </button>
                  {workoutExercises.length > 0 && (
                    <Button
                      className="w-full h-12 rounded-xl"
                      onClick={handleFinishWorkout}
                      disabled={loading || exercisesLoading || isSaving || !exercises?.length}
                    >
                      {isSaving ? "Saving..." : "Finish Workout"}
                    </Button>
                  )}
                </div>
              )}

              {step === STEPS.LOG_SETS && (
                <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                  <SetLogger
                    key={sets.length}
                    setNumber={sets.length + 1}
                    onComplete={handleSetComplete}
                    restTimerStart={restTimerStart}
                    onRestTimerStart={setRestTimerStart}
                    lastSessionLine={lastSessionLine}
                    exerciseName={currentExercise?.name}
                    historySessions={historySessions}
                    historyLoading={historyLoading}
                    historyError={historyError}
                    onBack={() => {
                      if (sets.length === 0) {
                        setStep(STEPS.SELECT_EXERCISE);
                      } else {
                        setStep(STEPS.REVIEW);
                      }
                    }}
                    {...(() => {
                      const defaults = getExerciseDefaults(currentExercise.id);
                      if (sets.length > 0) {
                        const lastSet = sets[sets.length - 1];
                        return {
                          defaultReps: lastSet.reps.toString(),
                          defaultWeight: lastSet.weight.toString()
                        };
                      }
                      return defaults;
                    })()}
                  />
                </div>
              )}

              {step === STEPS.REVIEW && (
                <ReviewStep
                  exercise={currentExercise}
                  sets={sets}
                  onConfirm={handleExerciseComplete}
                  onBack={() => setStep(STEPS.LOG_SETS)}
                  onRemoveSet={removeSetAtIndex}
                />
              )}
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
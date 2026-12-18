// Full-screen detail page for a saved workout (/workouts/:id).
// Reads the workout from WorkoutContext; deep links / missing details fall back to
// GET /api/workouts/:id/. Actions: Save as template, Repeat workout, Edit, Rename and Delete (⋯ menu).
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { slidePage } from "../utils/pageMotion";
import { ArrowLeft, BookmarkPlus, Pencil, RotateCcw, TextCursorInput, Trash2Icon, X } from "lucide-react";
import useWorkoutDetail from "../hooks/useWorkoutDetail";
import useGoBack from "../hooks/useGoBack";
import { useWorkouts } from "../contexts/WorkoutContext";
import { useAuth } from "../contexts/AuthContext";
import { useExercises } from "../contexts/ExerciseContext";
import { useToast } from "../hooks/use-toast";
import { Button } from "./ui/button";
import { ActionMenu } from "./ui/action-menu";
import { LoadError } from "./ui/load-error";
import { ConfirmSheet } from "./ui/sheet";
import SaveTemplateDialog from "./SaveTemplateDialog";
import { CancelWorkoutDialog } from "./workoutLogger/CancelWorkoutDialog";
import RenameWorkoutDialog from "./RenameWorkoutDialog";
import { templateExercisesFromWorkout } from "../utils/workoutTemplate";
import { deleteDraft, draftFromTemplate, saveDraft } from "../utils/workoutDrafts";
import { editDraftId, getEditDraft, hasEditChanges, startEdit } from "../utils/workoutEdit";
import { forgetPlace } from "../utils/keptPages";
import { formatWorkoutDateTime } from "../utils/formatDate";
import PerformedExerciseList from "./PerformedExerciseList";
import WorkoutPrSection, { exerciseIdOf, useRecords, workoutPRs } from "./WorkoutPrSection";
import { performedExerciseInfo, repeatTemplateFromWorkout, workoutStats } from "../utils/workoutDetail";
import { formatVolumeFull } from "../utils/weight";
import { useWeightUnit } from "../contexts/PreferencesContext";

const prsHeading = (n) => (n === 1 ? "1 PR" : `${n} PRs`);

function Stat({ label, value }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading workout" role="status">
      <div className="h-7 w-2/3 rounded bg-muted" />
      <div className="h-4 w-1/2 rounded bg-muted" />
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((i) => <div key={i} className="h-16 rounded-xl bg-muted" />)}
      </div>
      {[1, 2, 3].map((i) => <div key={i} className="h-20 rounded-xl bg-muted" />)}
    </div>
  );
}

export default function WorkoutDetailPage() {
  const unit = useWeightUnit();
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const navigate = useNavigate();
  const goBack = useGoBack("/");
  const { toast } = useToast();
  const { user } = useAuth();
  const { deleteWorkout, wasDeleted, renameWorkout } = useWorkouts();
  const { exerciseMap } = useExercises();
  const [deleting, setDeleting] = useState(false);
  const { workout, status, retry } = useWorkoutDetail(id, deleting);
  const performed = Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : [];
  const exerciseIds = [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))].sort((x, y) => x - y);
  const { byId: records, ready: recordsReady } = useRecords(exerciseIds);
  const prs = recordsReady && workout ? workoutPRs(performed, records, workout.id) : [];
  const nameOf = (exerciseId) =>
    performedExerciseInfo(performed.find((pe) => exerciseIdOf(pe) === exerciseId), exerciseMap)?.name || "Exercise";

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const editDraft = getEditDraft(id, user);
  const isEdited = !!editDraft && hasEditChanges(editDraft);
  useEffect(() => {
    const left = getEditDraft(id, user);
    if (left && !hasEditChanges(left)) deleteDraft(left.id); // opened and left as it was
  }, [id, user]);
  const handleEdit = () => {
    if (!isEdited) startEdit(workout, user);
    slidePage("forward", () => navigate(`/log/${editDraftId(id)}`));
  };

  const repeatingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true; // re-set: StrictMode runs cleanup + effect again on mount
    return () => { mountedRef.current = false; };
  }, []);

  const handleDelete = async () => {
    setConfirmDelete(false);
    setDeleting(true);
    try {
      await deleteWorkout(id);
      toast({ title: "Workout deleted", variant: "success", duration: 2000 });
      if (mountedRef.current) navigate("/", { replace: true }); // user may have left already
    } catch (err) {
      if (mountedRef.current) setDeleting(false);
      console.error("Error deleting workout:", err);
      toast({
        title: "Error",
        description: "Failed to delete workout. Please try again.",
        variant: "destructive",
        duration: 3000,
      });
    }
  };

  const repeatTemplate = workout ? repeatTemplateFromWorkout(workout, exerciseMap) : null;
  const handleRepeat = () => {
    if (deleting || repeatingRef.current || !repeatTemplate?.exercises.length) return;
    repeatingRef.current = true;
    forgetPlace("/"); // leaving Home's context for the logger
    const draft = saveDraft(draftFromTemplate(repeatTemplate));
    slidePage("forward", () => navigate(`/log/${encodeURIComponent(draft.id)}`, { replace: true })); // back goes to where this page was opened
  };

  const canSaveTemplate = !!workout && templateExercisesFromWorkout(workout).length > 0;
  const canRepeat = !!repeatTemplate && repeatTemplate.exercises.length > 0;
  const stats = workout ? workoutStats(workout) : null;

  // Back to the page of a workout deleted from its editor; the delete here goes Home by itself
  if (!deleting && wasDeleted(id)) return <Navigate to="/" replace />;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top,0px)]">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 px-2">
          <Button variant="ghost" size="icon" className="h-11 w-11" onClick={goBack} aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          {status === "ready" ? (
            <h1 className="line-clamp-2 min-w-0 flex-1 break-words text-base font-semibold leading-5">
              {workout?.name || "Untitled Workout"}
            </h1>
          ) : (
            <h1 className="min-w-0 flex-1 truncate text-base font-semibold leading-5">Workout</h1>
          )}
          {status === "ready" && !deleting && (
            <ActionMenu
              items={[
                { label: isEdited ? "Continue editing" : "Edit workout", icon: Pencil, onSelect: handleEdit },
                ...(isEdited ? [{ label: "Discard changes", icon: X, onSelect: () => setConfirmDiscard(true) }] : []),
                { label: "Rename", icon: TextCursorInput, onSelect: () => setRenameOpen(true) },
                { label: "Delete workout", icon: Trash2Icon, destructive: true, onSelect: () => setConfirmDelete(true) },
              ]}
            />
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-4">
        {status === "loading" && <DetailSkeleton />}

        {status === "notFound" && (
          <div className="py-16 text-center">
            <h2 className="text-lg font-semibold">Workout not found</h2>
            <p className="mt-1 text-sm text-muted-foreground">It may have been deleted.</p>
            <Button className="mt-6 h-11 rounded-xl" onClick={() => navigate("/", { replace: true })}>
              Back to Home
            </Button>
          </div>
        )}

        {status === "error" && (
          <LoadError title="Couldn't load this workout" className="py-16" onRetry={retry} />
        )}

        {status === "ready" && workout && (
          <>
            <p className="text-sm text-muted-foreground">
              {formatWorkoutDateTime(workout)}
            </p>

            <dl className="mt-4 grid grid-cols-3 gap-2">
              <Stat label="Volume" value={formatVolumeFull(stats.volume, unit)} />
              <Stat label="Exercises" value={stats.exerciseCount} />
              <Stat label="Sets" value={stats.setCount} />
            </dl>

            {stats.exerciseCount === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No exercises logged.</p>
            ) : (
              <>
                <WorkoutPrSection prs={prs} nameOf={nameOf} heading={prsHeading} className="mt-4" />
                <PerformedExerciseList workout={workout} exerciseMap={exerciseMap} prs={prs} className="mt-4" />
              </>
            )}
          </>
        )}
      </main>

      {status === "ready" && workout && (canRepeat || canSaveTemplate) && (
        <div className="sticky bottom-0 z-20 border-t bg-background/90 backdrop-blur pb-[env(safe-area-inset-bottom,0px)]">
          <div className="mx-auto flex max-w-2xl flex-wrap gap-2 px-4 py-3">
            {canSaveTemplate && (
              <Button
                variant="outline"
                className="h-auto min-h-[48px] max-w-full grow whitespace-normal rounded-xl"
                disabled={deleting}
                onClick={() => setTemplateOpen(true)}
              >
                <BookmarkPlus className="h-4 w-4" />
                Save as template
              </Button>
            )}
            {canRepeat && (
              <Button className="h-auto min-h-[48px] max-w-full flex-[2] basis-auto whitespace-normal rounded-xl text-base" disabled={deleting} onClick={handleRepeat}>
                <RotateCcw className="h-4 w-4" />
                Repeat workout
              </Button>
            )}
          </div>
        </div>
      )}

      <ConfirmSheet
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        icon={Trash2Icon}
        title={`Delete “${(workout?.name || "Untitled Workout").trim()}”?`}
        description="This action can’t be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={handleDelete}
      />
      <CancelWorkoutDialog
        editing
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        onConfirm={() => { deleteDraft(editDraftId(id)); setConfirmDiscard(false); }}
      />
      {workout && (
        <SaveTemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} workout={workout} />
      )}
      {workout && (
        <RenameWorkoutDialog
          open={renameOpen}
          onOpenChange={setRenameOpen}
          workout={workout}
          onRename={(name) => renameWorkout(id, name)}
        />
      )}
    </div>
  );
}

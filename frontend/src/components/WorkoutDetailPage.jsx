// Full-screen detail page for a saved workout (/workouts/:id).
// Reads the workout from WorkoutContext; deep links / missing details fall back to
// GET /api/workouts/:id/. Actions: Save as template, Repeat workout, Edit, Rename and Delete (⋯ menu).
// Layout (session-glance 02): short workout title with its day in the top bar, the Session Glance summary card
// (only with a strength lift), then one lift card per performed exercise.
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, BookmarkPlus, Pencil, RotateCcw, TextCursorInput, Trash2Icon, X } from "lucide-react";
import useWorkoutDetail from "../hooks/useWorkoutDetail";
import { useNav, Redirect, useBack } from "../contexts/NavigationContext";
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
import PerformedExerciseList from "./PerformedExerciseList";
import { trainedAreas } from "./areas/AreaChips";
import { SessionGlanceCard, SessionGlanceSkeleton } from "./workoutDetail/SessionGlanceCard";
import useSessionGlance from "../hooks/useSessionGlance";
import { exerciseIdOf, useRecords, workoutPRs } from "../hooks/useWorkoutRecords";
import { repeatTemplateFromWorkout, workoutMetaLine, workoutStats } from "../utils/workoutDetail";
import { useWeightUnit } from "../contexts/PreferencesContext";
import { shortWorkoutTitle } from "../utils/shortNames";
import { formatWorkoutDay } from "../utils/formatDate";
import { hasSummary } from "../utils/sessionGlance";

function DetailSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-label="Loading workout" role="status">
      <div className="h-5 w-2/3 rounded bg-muted" />
      {[1, 2, 3].map((i) => <div key={i} className="h-20 rounded-xl bg-muted" />)}
    </div>
  );
}

export default function WorkoutDetailPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const nav = useNav();
  const goBack = useBack("/");
  const { toast } = useToast();
  const { user } = useAuth();
  const { deleteWorkout, wasDeleted, renameWorkout } = useWorkouts();
  const { exerciseMap } = useExercises();
  const [deleting, setDeleting] = useState(false);
  const { workout, status, retry } = useWorkoutDetail(id, deleting);
  const performed = Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : [];
  const exerciseIds = [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))].sort((x, y) => x - y);
  const { byId: records, ready: recordsReady } = useRecords(exerciseIds, { kept: true });
  const prs = recordsReady && workout ? workoutPRs(performed, records, workout.id) : [];
  // Only a workout with a strength lift has a summary: a cardio-only one never asks, so it never shows a skeleton
  const areas = trainedAreas(workout, exerciseMap);
  const areaCount = areas.length;
  const liftCount = (workout?.performed_exercises || []).filter((row) => row.sets > 0).length;
  const { glance, status: glanceStatus } = useSessionGlance(id, status === "ready" && areaCount > 0);
  const glanceLoading = areaCount > 0 && glanceStatus === "loading";
  const showsGlance = areaCount > 0 && glanceStatus === "ready" && hasSummary(glance);
  // Without a summary card (cardio only, or no answer) the volume and set count stay on the page as one muted line
  const unit = useWeightUnit();
  const metaLine = workout && !glanceLoading && !showsGlance ? workoutMetaLine(workout, unit, { showDay: false }) : "";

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
    nav.go(`/log/${editDraftId(id)}`); // the navigator slides it forward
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
      if (mountedRef.current) nav.back({ fallback: "/" }); // user may have left already; replace would leave a dead step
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
    nav.replace(`/log/${encodeURIComponent(draft.id)}`, { slide: true }); // back goes to where this page was opened
  };

  const canSaveTemplate = !!workout && templateExercisesFromWorkout(workout).length > 0;
  const canRepeat = !!repeatTemplate && repeatTemplate.exercises.length > 0;
  const stats = workout ? workoutStats(workout) : null;
  const fullName = (workout?.name || "").trim() || "Untitled Workout";

  // Back to the page of a workout deleted from its editor; the delete here goes Home by itself
  if (!deleting && wasDeleted(id)) return <Redirect to="/" />;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top,0px)]">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex min-h-[3.5rem] max-w-2xl items-center gap-1 px-2">
          <Button variant="ghost" size="icon" className="h-11 w-11" onClick={goBack} aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          {status === "ready" ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1">
              <h1 className="min-w-0 break-words text-[length:min(1rem,6vw)] font-semibold leading-[1.25]" aria-label={fullName}>
                {shortWorkoutTitle(fullName) || fullName}
              </h1>
              <span className="text-sm text-muted-foreground" data-testid="workout-day">{formatWorkoutDay(workout)}</span>
            </div>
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
            <Button className="mt-6 h-11 rounded-xl" onClick={() => nav.replace("/")}>
              Back to Home
            </Button>
          </div>
        )}

        {status === "error" && (
          <LoadError title="Couldn't load this workout" className="py-16" onRetry={retry} />
        )}

        {status === "ready" && workout && (
          <>
            {glanceLoading && <SessionGlanceSkeleton areas={areas} liftCount={liftCount} />}
            {showsGlance && <SessionGlanceCard glance={glance} />}
            {metaLine && (
              <p className="break-words text-sm text-muted-foreground tabular-nums" data-testid="workout-meta">
                {metaLine}
              </p>
            )}

            {stats.exerciseCount === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No exercises logged.</p>
            ) : (
              <PerformedExerciseList workout={workout} exerciseMap={exerciseMap} prs={prs} className={glanceLoading || showsGlance || metaLine ? "mt-3" : undefined} />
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

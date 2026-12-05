// Full-screen detail page for a saved workout (/workouts/:id).
// Reads the workout from WorkoutContext; deep links / missing details fall back to
// GET /api/workouts/:id/. Actions: Save as template, Repeat workout, Delete (⋯ menu).
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookmarkPlus, MoreHorizontal, RotateCcw, Trash2Icon } from "lucide-react";
import { getWorkoutDetail } from "../api";
import { useWorkouts } from "../contexts/WorkoutContext";
import { useExercises } from "../contexts/ExerciseContext";
import { useToast } from "../hooks/use-toast";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { ConfirmSheet } from "./ui/sheet";
import SaveTemplateDialog from "./SaveTemplateDialog";
import { templateExercisesFromWorkout } from "../utils/workoutTemplate";
import { draftFromTemplate, saveDraft } from "../utils/workoutDrafts";
import { forgetHomeScroll } from "../utils/homeScroll";
import { formatWorkoutDateTime } from "../utils/formatDate";
import {
  exerciseVolume,
  formatSetGroup,
  formatVolume,
  groupSets,
  orderedPerformedExercises,
  performedExerciseInfo,
  repeatTemplateFromWorkout,
  workoutStats,
} from "../utils/workoutDetail";

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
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

// Context copy if it has details; otherwise fetch. status: loading | ready | notFound | error.
// `frozen` keeps the last ready workout on screen (e.g. while it's being deleted and
// drops out of the context list) instead of refetching.
function useWorkoutDetail(id, frozen) {
  const { workouts } = useWorkouts();
  const fromContext = workouts.find((w) => w.id === id);
  const contextHasDetail = !!fromContext && Array.isArray(fromContext.performed_exercises);
  const [fetched, setFetched] = useState(null);
  const [status, setStatus] = useState(contextHasDetail ? "ready" : "loading");
  const [attempt, setAttempt] = useState(0);

  const lastReadyRef = useRef(null);

  useEffect(() => {
    if (frozen) return;
    if (contextHasDetail) { setStatus("ready"); return; }
    if (!Number.isInteger(id) || id <= 0) { setStatus("notFound"); return; }
    let alive = true;
    setStatus("loading");
    getWorkoutDetail(id)
      .then((data) => {
        if (!alive) return;
        if (!data) { setStatus("notFound"); return; }
        setFetched({ id, data });
        setStatus("ready");
      })
      .catch((err) => {
        if (!alive) return;
        setStatus(err?.response?.status === 404 ? "notFound" : "error");
      });
    return () => { alive = false; };
  }, [id, contextHasDetail, attempt, frozen]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  if (frozen && lastReadyRef.current) return { workout: lastReadyRef.current, status: "ready", retry };
  const fetchedData = fetched?.id === id ? fetched.data : null; // never show another id's data
  const workout = contextHasDetail ? fromContext : fetchedData && { ...fromContext, ...fetchedData };
  let resolved = contextHasDetail ? "ready" : status;
  if (resolved === "ready" && !workout) resolved = "loading"; // id changed; effect hasn't run yet
  const result = { workout, status: resolved, retry };
  if (result.status === "ready" && workout) lastReadyRef.current = workout;
  return result;
}

export default function WorkoutDetailPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { deleteWorkout } = useWorkouts();
  const { exerciseMap } = useExercises();
  const [deleting, setDeleting] = useState(false);
  const { workout, status, retry } = useWorkoutDetail(id, deleting);

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const repeatingRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true; // re-set: StrictMode runs cleanup + effect again on mount
    return () => { mountedRef.current = false; };
  }, []);

  // Back: pop history when we came from inside the app (Home restores its scroll), else go Home.
  const goBack = () => {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate("/");
  };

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
    forgetHomeScroll(); // leaving Home's context for the logger
    const draft = saveDraft(draftFromTemplate(repeatTemplate));
    navigate(`/log/${encodeURIComponent(draft.id)}`);
  };

  const canSaveTemplate = !!workout && templateExercisesFromWorkout(workout).length > 0;
  const canRepeat = !!repeatTemplate && repeatTemplate.exercises.length > 0;
  const stats = workout ? workoutStats(workout) : null;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top,0px)]">
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 px-2">
          <Button variant="ghost" size="icon" className="h-11 w-11" onClick={goBack} aria-label="Back">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <span className="flex-1 truncate text-base font-semibold">
            {status === "ready" ? workout?.name || "Untitled Workout" : "Workout"}
          </span>
          {status === "ready" && !deleting && (
            <Popover open={menuOpen} onOpenChange={setMenuOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="More actions">
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-1">
                <Button
                  variant="ghostDestructive"
                  className="h-11 w-full justify-start"
                  onClick={() => { setMenuOpen(false); setConfirmDelete(true); }}
                >
                  <Trash2Icon className="mr-2 h-4 w-4" />
                  Delete workout
                </Button>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-4">
        {status === "loading" && <DetailSkeleton />}

        {status === "notFound" && (
          <div className="py-16 text-center">
            <h1 className="text-lg font-semibold">Workout not found</h1>
            <p className="mt-1 text-sm text-muted-foreground">It may have been deleted.</p>
            <Button className="mt-6 h-11 rounded-xl" onClick={() => navigate("/", { replace: true })}>
              Back to Home
            </Button>
          </div>
        )}

        {status === "error" && (
          <div className="py-16 text-center">
            <h1 className="text-lg font-semibold">Couldn’t load this workout</h1>
            <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
            <Button className="mt-6 h-11 rounded-xl" onClick={retry}>Retry</Button>
          </div>
        )}

        {status === "ready" && workout && (
          <>
            <h1 className="text-2xl font-bold tracking-tight">{workout.name || "Untitled Workout"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatWorkoutDateTime(workout.date)}
            </p>

            <dl className="mt-4 grid grid-cols-3 gap-2">
              <Stat label="Volume" value={formatVolume(stats.volume)} />
              <Stat label="Exercises" value={stats.exerciseCount} />
              <Stat label="Sets" value={stats.setCount} />
            </dl>

            {stats.exerciseCount === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No exercises logged.</p>
            ) : (
              <ul className="mt-4 space-y-2" aria-label="Exercises">
                {orderedPerformedExercises(workout).map((pe) => {
                  const info = performedExerciseInfo(pe, exerciseMap);
                  return (
                    <li key={pe.id} className="rounded-xl border bg-card px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate font-semibold">{info?.name || "Exercise"}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {pe.sets} {pe.sets === 1 ? "set" : "sets"} · {formatVolume(exerciseVolume(pe))}
                        </span>
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-2" aria-label={`${info?.name || "Exercise"} sets`}>
                        {groupSets(pe).map((g, i) => (
                          <li key={i} className="rounded-md bg-muted/40 px-2.5 py-1 text-sm tabular-nums">
                            {formatSetGroup(g)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </main>

      {status === "ready" && workout && (canRepeat || canSaveTemplate) && (
        <div className="sticky bottom-0 z-20 border-t bg-background/90 backdrop-blur pb-[env(safe-area-inset-bottom,0px)]">
          <div className="mx-auto flex max-w-2xl gap-2 px-4 py-3">
            {canSaveTemplate && (
              <Button
                variant="outline"
                className="h-12 shrink-0 rounded-xl"
                disabled={deleting}
                onClick={() => setTemplateOpen(true)}
              >
                <BookmarkPlus className="h-4 w-4" />
                Save as template
              </Button>
            )}
            {canRepeat && (
              <Button className="h-12 flex-1 rounded-xl text-base" disabled={deleting} onClick={handleRepeat}>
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
      {workout && (
        <SaveTemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} workout={workout} />
      )}
    </div>
  );
}

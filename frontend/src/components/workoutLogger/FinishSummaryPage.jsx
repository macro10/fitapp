// Finish summary (/workouts/:id/summary), shown after a workout is saved.
// Duration comes from the navigation state (absent on a deep link → not shown); PRs are
// computed from each exercise's session history; the comparison uses the most recent
// earlier workout with the same name from WorkoutContext.
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { BookmarkPlus, CheckCircle2, Trophy, TrendingDown, TrendingUp } from "lucide-react";
import { getExerciseHistory } from "../../api";
import { useWorkouts } from "../../contexts/WorkoutContext";
import { useExercises } from "../../contexts/ExerciseContext";
import useWorkoutDetail from "../../hooks/useWorkoutDetail";
import { Button } from "../ui/button";
import { BottomActionBar } from "../ui/bottom-action-bar";
import SaveTemplateDialog from "../SaveTemplateDialog";
import PerformedExerciseList from "../PerformedExerciseList";
import { forgetHomeScroll } from "../../utils/homeScroll";
import { templateExercisesFromWorkout } from "../../utils/workoutTemplate";
import { formatVolume, performedExerciseInfo, workoutStats } from "../../utils/workoutDetail";
import { compareVolume, detectPRs, findPreviousWorkout, formatDuration } from "../../utils/finishSummary";
import { formatShortDate } from "../../utils/formatDate";

const HISTORY_LIMIT = 100; // the endpoint's max: enough sessions for a fair prior best

const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise;

// Session history per exercise in the workout: { [exerciseId]: sessions }. Exercises whose
// history fails to load are left out (so they can't show a PR). `ready` once all settled.
function useHistories(exerciseIds) {
  const key = exerciseIds.join(",");
  const [state, setState] = useState({ key: null, byId: {} });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const ids = key.split(",");
    Promise.allSettled(ids.map((id) => getExerciseHistory(id, HISTORY_LIMIT))).then((results) => {
      if (!alive) return;
      const byId = {};
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && Array.isArray(r.value)) byId[ids[i]] = r.value;
      });
      setState({ key, byId });
    });
    return () => { alive = false; };
  }, [key]);
  return { byId: state.key === key ? state.byId : {}, ready: !key || state.key === key };
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

const signed = (n, fmt) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : fmt(0));

export default function FinishSummaryPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const navigate = useNavigate();
  const location = useLocation();
  const { workouts, loading: workoutsLoading } = useWorkouts();
  const { exerciseMap } = useExercises();
  const { workout, status, retry } = useWorkoutDetail(id, false);
  const [templateOpen, setTemplateOpen] = useState(false);

  const performed = useMemo(
    () => (Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : []),
    [workout]
  );
  const exerciseIds = useMemo(
    () => [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))].sort((a, b) => a - b),
    [performed]
  );
  const { byId: histories, ready: historiesReady } = useHistories(exerciseIds);

  const done = () => {
    forgetHomeScroll(); // Home opens at the top, with the new workout first
    navigate("/", { replace: true });
  };

  const duration = formatDuration(location.state?.durationMs);
  const stats = workout ? workoutStats(workout) : null;
  const prs = historiesReady && workout ? detectPRs(performed, histories, workout.id, workout.date) : [];
  const previous = workout ? findPreviousWorkout(workouts, workout) : null;
  const comparison = previous?.total_volume != null && stats ? compareVolume(stats.volume, previous.total_volume) : null;
  const nameOf = (exerciseId) => {
    const pe = performed.find((p) => exerciseIdOf(p) === exerciseId);
    return performedExerciseInfo(pe, exerciseMap)?.name || "Exercise";
  };
  const canSaveTemplate = !!workout && templateExercisesFromWorkout(workout).length > 0;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background pt-[env(safe-area-inset-top,0px)]">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
        {status === "loading" && (
          <div className="py-16 text-center text-sm text-muted-foreground" role="status">
            Loading summary…
          </div>
        )}

        {(status === "error" || status === "notFound") && (
          <div className="py-16 text-center">
            <h1 className="text-lg font-semibold">
              {status === "notFound" ? "Workout not found" : "Couldn’t load the summary"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {status === "notFound" ? "It may have been deleted." : "Your workout is saved. Check your connection and try again."}
            </p>
            {status === "error" && (
              <Button className="mt-6 h-11 rounded-xl" onClick={retry}>Retry</Button>
            )}
          </div>
        )}

        {status === "ready" && workout && (
          <>
            <div className="flex flex-col items-center text-center">
              <CheckCircle2 className="h-12 w-12 text-primary" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-primary">Workout saved</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">{workout.name || "Untitled Workout"}</h1>
            </div>

            <dl className={`mt-6 grid gap-2 ${duration ? "grid-cols-2" : "grid-cols-3"}`}>
              {duration && <Stat label="Duration" value={duration} />}
              <Stat label="Volume" value={`${formatVolume(stats.volume)} lb`} />
              <Stat label="Exercises" value={stats.exerciseCount} />
              <Stat label="Sets" value={stats.setCount} />
            </dl>

            {prs.length > 0 && (
              <section className="mt-6" aria-label="Personal records">
                <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-primary">
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                  {prs.length === 1 ? "New PR" : `${prs.length} new PRs`}
                </h2>
                <ul className="space-y-2">
                  {prs.map((pr) => (
                    <li
                      key={pr.exerciseId}
                      data-testid="pr-row"
                      className="flex items-baseline justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3"
                    >
                      <span className="truncate font-semibold">{nameOf(pr.exerciseId)}</span>
                      <span className="shrink-0 text-sm tabular-nums">
                        <span className="font-semibold">{pr.weight} lb</span>
                        <span className="text-muted-foreground"> · prev {pr.previousBest} lb</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-6 rounded-xl border bg-card px-4 py-3" aria-label="Compared with last time">
              {comparison ? (
                <div className="flex items-center gap-3">
                  {comparison.delta >= 0 ? (
                    <TrendingUp className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold tabular-nums">
                      {signed(comparison.delta, (v) => `${formatVolume(v)} lb`)}
                      {comparison.percent != null && ` (${signed(comparison.percent, (v) => `${v}%`)})`}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      vs last {previous.name?.trim() || "workout"}
                      {formatShortDate(previous.date) ? ` · ${formatShortDate(previous.date)}` : ""}
                    </p>
                  </div>
                </div>
              ) : workoutsLoading ? (
                <p className="text-sm text-muted-foreground" role="status">Loading comparison…</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  First time logging this workout — next time you’ll see how it compares.
                </p>
              )}
            </section>

            {stats.exerciseCount > 0 && (
              <section className="mt-6" aria-labelledby="logged-exercises">
                <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground" id="logged-exercises">Logged exercises</h2>
                <PerformedExerciseList workout={workout} exerciseMap={exerciseMap} />
              </section>
            )}
          </>
        )}
      </main>

      <BottomActionBar
        primary={
          <Button className="h-12 rounded-xl text-base" onClick={done}>
            Done
          </Button>
        }
        secondary={
          canSaveTemplate ? (
            <Button variant="outline" className="h-12 shrink-0 rounded-xl" onClick={() => setTemplateOpen(true)}>
              <BookmarkPlus className="h-4 w-4" />
              Save as template
            </Button>
          ) : null
        }
      />

      {workout && (
        <SaveTemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} workout={workout} />
      )}
    </div>
  );
}

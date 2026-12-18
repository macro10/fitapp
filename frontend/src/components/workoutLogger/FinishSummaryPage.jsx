// Finish summary (/workouts/:id/summary), shown after a workout is saved.
// Duration comes from the navigation state (absent on a deep link → not shown); PRs are the
// records endpoint's PR events whose workout_id is this workout (so a reopened older summary
// is judged only against earlier workouts); the comparison uses the most recent
// earlier workout with the same name from WorkoutContext. Two cardio-only workouts compare
// total duration (+ distance) instead of volume; that needs the previous workout's details.
// Which of the Crew's days this was is asked for on its own: while loading or on failure there is just no card.
// Strength Goals reached by this workout also come in the navigation state and are shown once.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { BookmarkPlus, CheckCircle2, Trophy, TrendingDown, TrendingUp } from "lucide-react";
import { getCrewDay, getExerciseRecords, getWorkoutDetail } from "../../api";
import { useWorkouts } from "../../contexts/WorkoutContext";
import { useExercises } from "../../contexts/ExerciseContext";
import useGoBack from "../../hooks/useGoBack";
import useWorkoutDetail from "../../hooks/useWorkoutDetail";
import { Button } from "../ui/button";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { ProgressRing } from "../ui/progress-ring";
import SaveTemplateDialog from "../SaveTemplateDialog";
import PerformedExerciseList from "../PerformedExerciseList";
import { toDateKey } from "../../utils/bodyWeight";
import { crewDayText } from "../../utils/crew";
import { forgetPlace } from "../../utils/keptPages";
import { templateExercisesFromWorkout } from "../../utils/workoutTemplate";
import { performedExerciseInfo, workoutStats } from "../../utils/workoutDetail";
import { formatVolume } from "../../utils/weight";
import {
  compareCardio, compareVolume, findPreviousWorkout, formatDuration, isCardioOnlyWorkout,
} from "../../utils/finishSummary";
import { formatDistance, formatDuration as formatClock } from "../../utils/cardio";
import { formatShortDate } from "../../utils/formatDate";
import { formatPrValue, PR_LABEL } from "../../utils/exerciseDetail";
import { formatGoalTarget } from "../../utils/strengthGoal";

import { useWeightUnit } from "../../contexts/PreferencesContext";

const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise;

// Records per exercise in the workout: { [exerciseId]: records }. Exercises whose records
// fail to load are left out (so they show no PR). `ready` once all settled.
function useRecords(exerciseIds) {
  const key = exerciseIds.join(",");
  const [state, setState] = useState({ key: null, byId: {} });
  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    const ids = key.split(",");
    Promise.allSettled(ids.map((id) => getExerciseRecords(id))).then((results) => {
      if (!alive) return;
      const byId = {};
      results.forEach((r, i) => {
        if (r.status === "fulfilled" && Array.isArray(r.value?.prs)) byId[ids[i]] = r.value;
      });
      setState({ key, byId });
    });
    return () => { alive = false; };
  }, [key]);
  return { byId: state.key === key ? state.byId : {}, ready: !key || state.key === key };
}

const PR_KINDS = ["reps", "heaviest", "added", "e1rm", "distance", "pace"];

// This workout's PR events, in workout order (per exercise: reps, heaviest, added, e1rm, distance, pace).
function workoutPRs(performed, recordsById, workoutId) {
  const ids = [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))];
  return ids.flatMap((exerciseId) =>
    (recordsById[exerciseId]?.prs || [])
      .filter((pr) => pr.workout_id === workoutId && PR_KINDS.includes(pr.kind))
      .sort((a, b) => PR_KINDS.indexOf(a.kind) - PR_KINDS.indexOf(b.kind))
      .map((pr) => ({ ...pr, exerciseId }))
  );
}

// Details (performed exercises) of workout `id` from `workouts`, else fetched; null id = none.
// Result is keyed by id, so a changed id is "loading" until its own result arrives.
function useWorkoutDetails(id, workouts) {
  const fromList = id == null ? null : workouts.find((w) => w.id === id);
  const listed = Array.isArray(fromList?.performed_exercises) ? fromList : null;
  const [state, setState] = useState({ id: null, workout: null, error: false });
  useEffect(() => {
    if (id == null || listed) return undefined;
    let alive = true;
    getWorkoutDetail(id)
      .then((data) => { if (alive) setState({ id, workout: data || null, error: !data }); })
      .catch(() => { if (alive) setState({ id, workout: null, error: true }); });
    return () => { alive = false; };
  }, [id, listed]);
  if (id == null) return { workout: null, status: "none" };
  if (listed) return { workout: listed, status: "ready" };
  if (state.id !== id) return { workout: null, status: "loading" };
  return state.error ? { workout: null, status: "error" } : { workout: state.workout, status: "ready" };
}

const CREW_LATE_MS = 300;

// { day, late } once there is something to show, else null. `late`: the summary has been on screen for a moment, so the
// user may be reaching for something on it by now.
function useCrewDay(id, ready) {
  const [answer, setAnswer] = useState(null);
  const readyAt = useRef(null);
  useEffect(() => { readyAt.current = ready ? Date.now() : null; }, [id, ready]);
  useEffect(() => {
    let alive = true;
    getCrewDay(id, toDateKey())
      .then((day) => {
        if (!alive || !day) return;
        setAnswer({ id, day, late: readyAt.current !== null && Date.now() - readyAt.current > CREW_LATE_MS });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [id]);
  return answer?.id === id ? answer : null;
}

function CrewDay({ day }) {
  return (
    <section
      aria-label="Crew"
      className="mt-6 flex items-center gap-3 rounded-xl border bg-card px-4 py-3 motion-safe:animate-in motion-safe:fade-in-0"
    >
      <ProgressRing done={day.number} target={day.target} className="h-7 w-7 shrink-0" />
      <p className="min-w-0 flex-1 break-words font-semibold tabular-nums">{crewDayText(day)}</p>
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

// Goals reached by this workout, shown once: they leave the history entry, so coming back or reloading
// doesn't celebrate again.
function useReachedGoals() {
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const [goals] = useState(() => state?.reachedGoals || []);
  useEffect(() => {
    if (!state?.reachedGoals) return;
    const { reachedGoals, ...rest } = state;
    navigate(pathname, { replace: true, state: rest });
  }, [navigate, pathname, state]);
  return goals;
}

function ReachedGoals({ goals, unit }) {
  return (
    <section
      aria-label="Strength goals reached"
      className="mt-6 rounded-2xl border border-primary/40 bg-primary/10 px-5 pb-1 pt-4 text-center motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-500"
    >
      <ul>
        {goals.map((goal) => (
          <li key={goal.id}>
            <p className="break-words text-lg font-semibold leading-6">
              You did it: {goal.exercise.name} <span className="whitespace-nowrap num">{formatGoalTarget(goal, unit)}</span>
            </p>
            <Link
              to="/goals/new"
              state={{ exercise: goal.exercise }}
              aria-label={`Set the next one for ${goal.exercise.name}`}
              className="inline-flex min-h-[44px] items-center rounded-md px-2 text-[15px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Set the next one
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const signed = (n, fmt) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : fmt(0));

// One entry per exercise, its PRs in workoutPRs order (A40: the exercise name once, kinds under it).
function groupByExercise(prs) {
  const groups = [];
  prs.forEach((pr) => {
    const last = groups[groups.length - 1];
    if (last && last.exerciseId === pr.exerciseId) last.items.push(pr);
    else groups.push({ exerciseId: pr.exerciseId, items: [pr] });
  });
  return groups;
}

// PR value and previous best as display text, by kind. Weight PRs come in lb; shown in `unit`.
function prText(pr, unit) {
  return [formatPrValue(pr, pr.value, unit), formatPrValue(pr, pr.previous_best, unit)];
}

export default function FinishSummaryPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const done = useGoBack("/"); // LeaveSummary makes it Home from any page
  const unit = useWeightUnit();
  const location = useLocation();
  const { workouts, loading: workoutsLoading } = useWorkouts();
  const { exerciseMap } = useExercises();
  const { workout, status, retry } = useWorkoutDetail(id, false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const reachedGoals = useReachedGoals();

  const performed = useMemo(
    () => (Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : []),
    [workout]
  );
  const exerciseIds = useMemo(
    () => [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))].sort((a, b) => a - b),
    [performed]
  );
  const { byId: records, ready: recordsReady } = useRecords(exerciseIds);

  const crewDay = useCrewDay(id, status === "ready" && !!workout);

  // Home opens at the top, with the new workout first
  useEffect(() => { forgetPlace("/"); }, []);

  const duration = formatDuration(location.state?.durationMs);
  const stats = workout ? workoutStats(workout) : null;
  const prs = recordsReady && workout ? workoutPRs(performed, records, workout.id) : [];
  const previous = workout ? findPreviousWorkout(workouts, workout) : null;
  // Cardio-only workout: load the previous one's details, unless its summary shows no cardio.
  const cardioCompare = !!previous && isCardioOnlyWorkout(workout) && Number(previous.cardio_duration_sec) !== 0;
  const { workout: previousDetail, status: previousStatus } = useWorkoutDetails(cardioCompare ? previous.id : null, workouts);
  const previousLoading = previousStatus === "loading";
  // Details unavailable: no comparison at all (a cardio-only workout never shows "0 lb").
  const previousError = previousStatus === "error";
  const cardioComparison = previousStatus === "ready" ? compareCardio(workout, previousDetail) : null;
  const comparison = !previousLoading && !previousError && !cardioComparison && previous?.total_volume != null && stats
    ? compareVolume(stats.volume, previous.total_volume)
    : null;
  const trendUp = cardioComparison ? cardioComparison.duration.delta >= 0 : comparison?.delta >= 0;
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

            {reachedGoals.length > 0 && <ReachedGoals goals={reachedGoals} unit={unit} />}

            <dl className={`mt-6 grid gap-2 ${duration ? "grid-cols-2" : "grid-cols-3"}`}>
              {duration && <Stat label="Duration" value={duration} />}
              <Stat label="Volume" value={formatVolume(stats.volume, unit, { label: true })} />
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
                  {groupByExercise(prs).map(({ exerciseId, items }) => (
                    <li
                      key={exerciseId}
                      data-testid="pr-row"
                      className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3"
                    >
                      <span className="block break-words font-semibold">{nameOf(exerciseId)}</span>
                      {items.map((pr) => (
                        <span key={pr.kind} className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                          <span className="text-muted-foreground">{PR_LABEL[pr.kind]}</span>
                          <span className="ml-auto text-right tabular-nums">
                            <span className="whitespace-nowrap font-semibold">{prText(pr, unit)[0]}</span>{" "}
                            <span className="whitespace-nowrap text-muted-foreground">· prev {prText(pr, unit)[1]}</span>
                          </span>
                        </span>
                      ))}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-6 rounded-xl border bg-card px-4 py-3" aria-label="Compared with last time">
              {comparison || cardioComparison ? (
                <div className="flex items-center gap-3">
                  {trendUp ? (
                    <TrendingUp className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    {cardioComparison ? (
                      <p className="font-semibold tabular-nums" data-testid="cardio-comparison">
                        {signed(cardioComparison.duration.delta, formatClock)}
                        {cardioComparison.duration.percent != null &&
                          ` (${signed(cardioComparison.duration.percent, (v) => `${v}%`)})`}
                        {cardioComparison.distance &&
                          ` · ${signed(cardioComparison.distance.delta, (v) => `${formatDistance(v)} ${cardioComparison.distance.unit}`)}`}
                      </p>
                    ) : (
                      <p className="font-semibold tabular-nums">
                        {signed(comparison.delta, (v) => formatVolume(v, unit, { label: true }))}
                        {comparison.percent != null && ` (${signed(comparison.percent, (v) => `${v}%`)})`}
                      </p>
                    )}
                    <p className="truncate text-sm text-muted-foreground">
                      vs last {previous.name?.trim() || "workout"}
                      {formatShortDate(previous.workout_day) ? ` · ${formatShortDate(previous.workout_day)}` : ""}
                    </p>
                  </div>
                </div>
              ) : previousError ? (
                <p className="text-sm text-muted-foreground">Couldn’t load the comparison with last time.</p>
              ) : workoutsLoading || previousLoading ? (
                <p className="text-sm text-muted-foreground" role="status">Loading comparison…</p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  First time logging this workout — next time you’ll see how it compares.
                </p>
              )}
            </section>

            {crewDay && !crewDay.late && <CrewDay day={crewDay.day} />}

            {stats.exerciseCount > 0 && (
              <section className="mt-6" aria-labelledby="logged-exercises">
                <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground" id="logged-exercises">Logged exercises</h2>
                <PerformedExerciseList workout={workout} exerciseMap={exerciseMap} />
              </section>
            )}

            {crewDay?.late && <CrewDay day={crewDay.day} />}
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
            <Button variant="outline" className="h-auto min-h-[48px] max-w-full whitespace-normal rounded-xl" onClick={() => setTemplateOpen(true)}>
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

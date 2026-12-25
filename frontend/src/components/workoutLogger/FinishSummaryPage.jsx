// Finish summary (/workouts/:id/summary), shown after a workout is saved.
// Short workout title, one meta line (duration · volume · sets; the day instead of the duration when opened later) and one lift card per exercise with its
// records inside (calmer-screens 03), as on the workout view. Duration comes from the navigation state (absent
// on a deep link → not shown); PRs are the records endpoint's PR events whose workout_id is this workout (so a
// reopened older summary is judged only against earlier workouts); the comparison uses the most recent
// earlier workout with the same name from WorkoutContext. Two cardio-only workouts compare
// total duration (+ distance) instead of volume; that needs the previous workout's details.
// Which of the Crew's days this was is asked for on its own: while loading or on failure there is just no card.
// Strength Goals reached by this workout also come in the navigation state and are shown once.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useLastTab, useNav } from "../../contexts/NavigationContext";
import { BookmarkPlus, CheckCircle2, ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { getCrewDay, getWorkoutDetail } from "../../api";
import { useWorkouts } from "../../contexts/WorkoutContext";
import { useAuth } from "../../contexts/AuthContext";
import { useExercises } from "../../contexts/ExerciseContext";
import useWorkoutDetail from "../../hooks/useWorkoutDetail";
import { Button } from "../ui/button";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { ProgressRing } from "../ui/progress-ring";
import { pressClass, SurfaceLink } from "../ui/link-card";
import SaveTemplateDialog from "../SaveTemplateDialog";
import PerformedExerciseList from "../PerformedExerciseList";
import { AreaChips } from "../areas/AreaChips";
import { exerciseIdOf, useRecords, workoutPRs } from "../../hooks/useWorkoutRecords";
import { toDateKey } from "../../utils/bodyWeight";
import { crewDayText } from "../../utils/crew";
import { forgetPlace } from "../../utils/keptPages";
import { templateExercisesFromWorkout } from "../../utils/workoutTemplate";
import { workoutMetaLine, workoutStats } from "../../utils/workoutDetail";
import { shortWorkoutTitle } from "../../utils/shortNames";
import { formatVolumeFull } from "../../utils/weight";
import {
  compareCardio, compareVolume, findPreviousWorkout, formatDuration, isCardioOnlyWorkout,
} from "../../utils/finishSummary";
import { formatDistance, formatDuration as formatClock } from "../../utils/cardio";
import { formatShortDate } from "../../utils/formatDate";
import { FIRST_SUMMARY_HINT, rememberSeen, wasSeen } from "../../utils/seenOnce";
import { formatGoalTarget } from "../../utils/strengthGoal";

import { useWeightUnit } from "../../contexts/PreferencesContext";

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
      className={`relative mt-6 flex items-center gap-3 rounded-xl border bg-card px-4 py-3 motion-safe:animate-in motion-safe:fade-in-0 ${pressClass}`}
    >
      <ProgressRing done={day.number} target={day.target} className="h-7 w-7 shrink-0" />
      <SurfaceLink to="/friends/crew" className="min-w-0 flex-1 break-words font-semibold tabular-nums after:rounded-xl">
        {crewDayText(day)}
      </SurfaceLink>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </section>
  );
}

// Goals reached by this workout, shown once: they leave the history entry, so coming back or reloading
// doesn't celebrate again.
function useReachedGoals() {
  const nav = useNav();
  const { pathname, state } = useLocation();
  const [goals] = useState(() => state?.reachedGoals || []);
  useEffect(() => {
    if (!state?.reachedGoals) return;
    const { reachedGoals, ...rest } = state;
    nav.replace(pathname, { state: rest });
  }, [nav, pathname, state]);
  return goals;
}

const GoalWords = ({ goal, unit }) => (
  <>You did it: {goal.exercise.name} <span className="whitespace-nowrap num">{formatGoalTarget(goal, unit)}</span></>
);

function ReachedGoals({ goals, unit }) {
  return (
    <section
      aria-label="Strength goals reached"
      className={`relative mt-6 rounded-2xl border border-primary/40 bg-primary/10 px-[min(2.5rem,12.5vw)] pb-1 pt-4 text-center ${pressClass} motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-500`}
    >
      <ChevronRight data-chevron aria-hidden="true" className="absolute right-[min(1rem,5vw)] top-5 h-[min(1.25rem,6.25vw)] w-[min(1.25rem,6.25vw)] text-muted-foreground" />
      <ul>
        {goals.map((goal, i) => (
          <li key={goal.id}>
            <p className="break-words text-[length:min(1.125rem,9vw)] font-semibold leading-[1.35]">
              {i === 0 ? (
                // One link per banner (it opens all reached goals), named by every goal.
                <SurfaceLink
                  to="/goals/reached"
                  className="after:rounded-2xl"
                  aria-label={goals.length > 1 ? goals.map((g) => `You did it: ${g.exercise.name} ${formatGoalTarget(g, unit)}`).join(", ") : undefined}
                >
                  <GoalWords goal={goal} unit={unit} />
                </SurfaceLink>
              ) : (
                <GoalWords goal={goal} unit={unit} />
              )}
            </p>
            <Link
              to="/goals/new"
              state={{ exercise: goal.exercise }}
              aria-label={`Set the next one for ${goal.exercise.name}`}
              className="relative z-10 inline-flex min-h-[44px] items-center rounded-md px-2 text-[15px] font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

export default function FinishSummaryPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : NaN;
  const nav = useNav();
  const lastTab = useLastTab();
  const location = useLocation();
  const done = () => { // to the tab the workout was started from (older drafts: the last tab)
    nav.back({ to: location.state?.startTab || lastTab });
  };
  const unit = useWeightUnit();
  const { workouts, loading, loaded } = useWorkouts();
  const workoutsLoading = loading || !loaded; // not known yet (a reload of this page): nothing is decided from an empty list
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
  // Nothing to compare with: said once per user, on the first summary that has nothing
  const { username } = useAuth();
  const nothingToCompare = !!workout && !comparison && !cardioComparison && !previousError && !workoutsLoading && !previousLoading;
  const [hintSeen] = useState(() => wasSeen(FIRST_SUMMARY_HINT, username));
  useEffect(() => {
    if (nothingToCompare) rememberSeen(FIRST_SUMMARY_HINT, username);
  }, [nothingToCompare, username]);
  const trendUp = cardioComparison ? cardioComparison.duration.delta >= 0 : comparison?.delta >= 0;
  const fullName = workout?.name?.trim() || "Untitled Workout";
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
              {/* stops growing at 9vw, so a long word stays whole on a narrow screen with large text */}
              <h1 className="mt-1 max-w-full break-words text-[length:min(1.5rem,9vw)] font-bold leading-[1.25] tracking-tight" aria-label={fullName}>
                {shortWorkoutTitle(fullName) || fullName}
              </h1>
              <p className="mt-1 max-w-full break-words text-sm text-muted-foreground tabular-nums" data-testid="workout-meta">
                {workoutMetaLine(workout, unit, { duration })}
              </p>
              <AreaChips workout={workout} exerciseMap={exerciseMap} className="mt-2 justify-center" />
            </div>

            {reachedGoals.length > 0 && <ReachedGoals goals={reachedGoals} unit={unit} />}

            {/* a user who has seen the first-time sentence gets this card only once there is something to show:
                never a loading card that goes away again */}
            {!(hintSeen && !comparison && !cardioComparison && !previousError) && (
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
                        {signed(comparison.delta, (v) => formatVolumeFull(v, unit))}
                        {comparison.percent != null && ` (${signed(comparison.percent, (v) => `${v}%`)})`}
                      </p>
                    )}
                    <p className="break-words text-sm text-muted-foreground">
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
            )}

            {crewDay && !crewDay.late && <CrewDay day={crewDay.day} />}

            {stats.exerciseCount > 0 && (
              <section className="mt-6" aria-labelledby="logged-exercises">
                <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground" id="logged-exercises">Logged exercises</h2>
                <PerformedExerciseList workout={workout} exerciseMap={exerciseMap} prs={prs} />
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

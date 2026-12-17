// The facts for one muscle group, opened from the Muscle balance card: sets per week, exercises, last workout.
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getMuscleGroup } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { useResumableDraft } from "../../../hooks/useResumableDraft";
import { cn } from "../../../lib/utils";
import { toDateKey } from "../../../utils/bodyWeight";
import { latestResumableDraft } from "../../../utils/workoutDrafts";
import { relativeDay } from "../../../utils/workoutWeeks";
import { START_WORKOUT_PATH } from "../../ui/BottomNav";
import { Button } from "../../ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "../../ui/sheet";
import { setText } from "./BestLiftsCard";

const FIRST_EXERCISES = 5;
const FIRST_ALSO = 3;
const BAR_HEIGHT = 56; // px, the week with the most sets
const BEST_LABELS = { heaviest: "Heaviest Lift", added: "Most added weight", reps: "Most reps" };

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const rowClass = cn("-mx-2 flex min-h-[44px] items-center justify-between gap-3 rounded-lg px-2", focusRing);
const headingClass = "text-[13px] font-medium leading-[18px] tracking-normal text-muted-foreground";

export const setCount = (n) => `${n} ${n === 1 ? "set" : "sets"}`;

/** One bar per week before, then the last 7 days. */
function WeekBars({ weeks }) {
  const most = Math.max(...weeks.map((week) => week.sets));
  if (weeks.length < 2 || most === 0) return null;
  const before = weeks.slice(0, -1);
  const current = weeks[weeks.length - 1];
  const beforeLabel = before.length === 1 ? "1 week before" : `${before.length} weeks before`;
  return (
    <div
      role="img"
      aria-label={`Sets per week. ${beforeLabel}, oldest first: ${before.map((w) => w.sets).join(", ")}. Last 7 days: ${current.sets}.`}
      className="space-y-1 text-[0.6875rem] leading-4 text-muted-foreground num"
    >
      <div className="flex items-end gap-1.5">
        {weeks.map((week) => (
          <div key={week.start} className="min-w-0 flex-1 text-center">
            {week.sets}
            <div
              className={cn("rounded-sm", week === current ? "bg-foreground" : "bg-muted-foreground/40")}
              style={{ height: Math.max(2, (week.sets / most) * BAR_HEIGHT) }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between gap-3">
        <span>{beforeLabel}</span>
        <span>Last 7 days</span>
      </div>
    </div>
  );
}

function ExerciseRow({ exercise }) {
  const unit = useWeightUnit();
  const { best } = exercise;
  return (
    <Link to={`/exercises/${exercise.exercise_id}`} className={cn(rowClass, "py-2.5")}>
      <span className="min-w-0">
        <span className="block break-words text-[15px] font-medium leading-5">{exercise.exercise_name}</span>{" "}
        <span className="block text-[13px] leading-[18px] text-muted-foreground">{relativeDay(exercise.last_day)}</span>
      </span>
      {best && (
        <>
          {" "}
          <span className="shrink-0 whitespace-nowrap text-[15px] font-semibold leading-5 num">
            <span className="sr-only">{BEST_LABELS[best.kind]}: </span>
            {setText(best, unit)}
          </span>
        </>
      )}
    </Link>
  );
}

function AlsoRow({ exercise }) {
  return (
    <Link to={`/exercises/${exercise.exercise_id}`} className={cn(rowClass, "text-[13px] leading-[18px]")}>
      <span className="min-w-0 break-words">{exercise.exercise_name}</span>{" "}
      <span className="shrink-0 text-muted-foreground">{relativeDay(exercise.last_day)}</span>
    </Link>
  );
}

/** A titled list that starts short. `aside`: what the right column shows. */
function ExerciseList({ title, aside, exercises, first, Row }) {
  const [all, setAll] = useState(false);
  if (exercises.length === 0) return null;
  return (
    <section>
      <div className="flex justify-between gap-3">
        <h3 className={headingClass}>{title}</h3>
        {aside && <span aria-hidden="true" className={headingClass}>{aside}</span>}
      </div>
      <ul aria-label={title} className="divide-y">
        {(all ? exercises : exercises.slice(0, first)).map((exercise) => (
          <li key={exercise.exercise_id}><Row exercise={exercise} /></li>
        ))}
      </ul>
      {exercises.length > first && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className={cn("min-h-[44px] rounded-md text-sm text-muted-foreground underline-offset-4 hover:underline", focusRing)}
        >
          {all ? "Show less" : "Show more"}
        </button>
      )}
    </section>
  );
}

function Facts({ facts }) {
  const { weeks, exercises, also_worked_by: also, last_trained: last } = facts;
  const hasBests = exercises.some((exercise) => exercise.best?.kind === "heaviest");
  return (
    <>
      <WeekBars weeks={weeks} />
      <ExerciseList title="Exercises" aside={hasBests && "Heaviest Lift"} exercises={exercises} first={FIRST_EXERCISES} Row={ExerciseRow} />
      <ExerciseList title="Also worked by" exercises={also} first={FIRST_ALSO} Row={AlsoRow} />
      {(exercises.length > 0 || also.length > 0) && (
        <p className="text-[13px] leading-[18px] text-muted-foreground">Exercises from the last 6 months.</p>
      )}
      {last && (
        <section>
          <h3 className={headingClass}>Last trained</h3>
          <Link to={`/workouts/${last.workout_id}`} className={cn(rowClass, "py-2.5 text-[15px] leading-5")}>
            <span className="min-w-0 break-words font-medium">{last.workout_name}</span>{" "}
            <span className="shrink-0 text-muted-foreground">{relativeDay(last.workout_day)}</span>
          </Link>
        </section>
      )}
    </>
  );
}

function summary({ muscle_group: group, recent_sets, usual_sets, also_worked_by: also, last_trained: last }) {
  if (!last && also.length === 0 && !recent_sets && !usual_sets) {
    return { text: `No ${group} sets yet. They show up here once you log some.` };
  }
  const recent = `${setCount(recent_sets)} in the last 7 days`;
  return {
    text: usual_sets ? `${recent}, usually ${usual_sets}` : recent,
    note: usual_sets === null && "Your usual week shows up here after a few weeks of workouts.",
  };
}

/** Opens the selector filtered to the group, for the workout in progress (the resume bar's) if there is one. */
function StartButton({ group }) {
  const navigate = useNavigate();
  const draft = useResumableDraft();
  const open = () => {
    const current = latestResumableDraft(); // it may have been finished in another tab just now
    navigate(`${START_WORKOUT_PATH}?${current ? `draft=${encodeURIComponent(current.id)}&` : ""}group=${group}`);
  };
  return (
    <Button variant="outline" className="h-auto min-h-[48px] w-full whitespace-normal rounded-xl py-2" onClick={open}>
      {draft ? `Add ${group} exercises` : `Start ${group === "arms" ? "an" : "a"} ${group} workout`}
    </Button>
  );
}

/** Loads one group. Mounted anew for each group, so an answer for another group never lands here. */
function MuscleGroupFacts({ group }) {
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [facts, setFacts] = useState(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setFacts(await getMuscleGroup(group, toDateKey()));
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [group]);
  useEffect(() => {
    load();
  }, [load]);

  const { text, note } = status === "ready" ? summary(facts) : {};
  return (
    <div className="space-y-5 pb-1"> {/* pb: the scroll area would clip the button's border */}
      <div role="status" className="text-sm leading-5 num">
        {status === "loading" && <span className="sr-only">Loading {group}</span>}
        {text && <p>{text}</p>}
        {note && <p className="text-muted-foreground">{note}</p>}
      </div>
      {status === "loading" && <div className="h-64 animate-pulse rounded-2xl bg-muted" />}
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your {group} sets.</p>
          <Button variant="outline" className="h-11" onClick={load}>Retry</Button>
        </div>
      )}
      {status === "ready" && <Facts facts={facts} />}
      {/* Not while loading: the facts would push it from under a finger */}
      {status !== "loading" && <StartButton group={group} />}
    </div>
  );
}

/** `group`: a muscle group's name; it stays set while the sheet slides out. */
export default function MuscleGroupSheet({ group, open, onOpenChange, onCloseAutoFocus }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Lower and over a lighter backdrop than other sheets, so the group stays visible on the map */}
      <SheetContent
        aria-describedby={undefined}
        className="max-h-[75dvh]"
        overlayClassName="bg-black/30 backdrop-blur-none"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader>
          <SheetTitle className="capitalize">{group}</SheetTitle>
        </SheetHeader>
        <MuscleGroupFacts key={group} group={group} />
      </SheetContent>
    </Sheet>
  );
}

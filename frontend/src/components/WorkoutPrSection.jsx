// A workout's Personal Records (records endpoint PR events of that workout), shown on the finish
// summary and the own workout page: one card per exercise, its kinds under it, value and previous best.
import { useEffect, useState } from "react";
import PrMark from "./ui/pr-mark";
import { getExerciseRecords } from "../api";
import { useWeightUnit } from "../contexts/PreferencesContext";
import { formatPrValue, PR_LABEL } from "../utils/exerciseDetail";

export const exerciseIdOf = (pe) =>
  pe?.exercise && typeof pe.exercise === "object" ? pe.exercise.id : pe?.exercise;

// Records per exercise in the workout: { [exerciseId]: records }. Exercises whose records
// fail to load are left out (so they show no PR). `ready` once all settled.
export function useRecords(exerciseIds) {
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
export function workoutPRs(performed, recordsById, workoutId) {
  const ids = [...new Set(performed.map(exerciseIdOf).filter((x) => x != null))];
  return ids.flatMap((exerciseId) =>
    (recordsById[exerciseId]?.prs || [])
      .filter((pr) => pr.workout_id === workoutId && PR_KINDS.includes(pr.kind))
      .sort((a, b) => PR_KINDS.indexOf(a.kind) - PR_KINDS.indexOf(b.kind))
      .map((pr) => ({ ...pr, exerciseId }))
  );
}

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

const newPrs = (n) => (n === 1 ? "New PR" : `${n} new PRs`);

export default function WorkoutPrSection({ prs, nameOf, className, heading = newPrs }) {
  const unit = useWeightUnit();
  if (!prs.length) return null;
  return (
    <section className={className} aria-label="Personal records">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-foreground">
        <PrMark iconClassName="h-4 w-4" />
        {heading(prs.length)}
      </h2>
      <ul className="space-y-2">
        {groupByExercise(prs).map(({ exerciseId, items }) => (
          <li
            key={exerciseId}
            data-testid="pr-row"
            className="rounded-xl border bg-card px-4 py-3"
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
  );
}

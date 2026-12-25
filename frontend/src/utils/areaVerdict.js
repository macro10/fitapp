// Words of the Area page (/areas/:group): its verdict comes from the group's Muscle balance state.
import { isCardio } from "./cardio";
import { realSet } from "./feed";
import { parseDay } from "./formatDate";

export const AREA_GROUPS = ["chest", "back", "shoulders", "arms", "legs", "core"];

const VERDICTS = {
  above: "More than your usual",
  usual: "About your usual",
  less: "Less than your usual",
  resting: "Resting",
  none: "Not trained yet",
  new: "Just getting started",
};

/** The h1; "" for a state this version does not know. */
export const areaVerdict = (state) => VERDICTS[state] ?? "";

/** The usual as shown: a whole number of sets (at least 1); null without a usual. Bars keep their real values. */
export const shownUsual = (usual_sets) => (usual_sets ? Math.max(1, Math.round(usual_sets)) : null);

/** "6 sets in the last 7 days · you usually do 4"; the second half only with a usual. */
export function areaSubline({ recent_sets, usual_sets }) {
  const recent = `${recent_sets} ${recent_sets === 1 ? "set" : "sets"} in the last 7 days`;
  return usual_sets ? `${recent} · you usually do ${shownUsual(usual_sets)}` : recent;
}

/** "Start a <group> workout" is offered only when the area is behind. */
export const showsStartButton = (state) => state === "less" || state === "none";

/** The Sets per week chart in one sentence, for screen readers. */
export function areaChartSummary({ weeks, usual_sets }) {
  const before = weeks.slice(0, -1).map((week) => week.sets).join(", ");
  const summary = `Sets per week for the last ${weeks.length} weeks, oldest first: ${before}. Last 7 days: ${weeks[weeks.length - 1].sets}.`;
  return usual_sets ? `${summary} Your usual is ${shownUsual(usual_sets)}.` : summary;
}

/** Label of the sessions card: "Chest sessions". */
export const areaSessionsTitle = (group) => `${group.charAt(0).toUpperCase()}${group.slice(1)} sessions`;

const AGAINST_BEFORE = {
  more: (percent) => `${percent}% more than`,
  same: () => "about the same as",
  less: (percent) => `${percent}% less than`,
};

/** "Last session: 6% more than the one before" from the endpoint's `last_vs_previous`; null with nothing to compare. */
export function lastSessionLine(lastVsPrevious) {
  const words = AGAINST_BEFORE[lastVsPrevious?.direction];
  return words ? `Last session: ${words(lastVsPrevious.percent)} the one before` : null;
}

/** The sessions list's toggle: all of them, or, when there are more than the answer lists, the latest ones. */
export function sessionsToggleLabel(listed, total) {
  return total > listed ? `Show latest ${listed}` : `Show all ${listed}`;
}

/** Under the whole list when older sessions exist beyond it: "Latest 20 of 37 sessions"; else null. */
export function sessionsNote(listed, total) {
  return total > listed ? `Latest ${listed} of ${total} sessions` : null;
}

const capitalized = (group) => `${group.charAt(0).toUpperCase()}${group.slice(1)}`;

/** Label of the lifts card: "Chest lifts". */
export const areaLiftsTitle = (group) => `${capitalized(group)} lifts`;

/** The row from a lift's page back to its area: "All chest lifts". */
export const allLiftsLabel = (group) => `All ${group} lifts`;

/** The Area an exercise belongs to: its muscle group when it is a strength exercise with one; null otherwise. */
export function areaOfExercise(exercise) {
  if (!exercise || isCardio(exercise)) return null;
  return AREA_GROUPS.includes(exercise.muscle_group) ? exercise.muscle_group : null;
}

/** A lift's best set in the Weight Unit: "195 lb × 8"; bodyweight "10 × BW" / "10 × BW + 25 lb"; "" without a set. */
export const bestSetLine = (bestSet, unit) => (bestSet ? realSet(bestSet, unit) : "");

const TREND_WORDS = { rising: "Rising", stalled: "Steady", falling: "Easing" };

/**
 * The word beside a lift: its Lift Trend ("Rising" | "Steady" | "Easing"), or since when it has not been done
 * ("Not since Aug", with the year when it is not this one). null when there is nothing to say.
 */
export function trendWord({ trend, last_done }, now = new Date()) {
  if (trend !== "old") return TREND_WORDS[trend] ?? null;
  const day = last_done ? parseDay(last_done) : null;
  if (!day || Number.isNaN(day.getTime())) return null;
  const month = day.toLocaleDateString("en-US", { month: "short" });
  return day.getFullYear() === now.getFullYear() ? `Not since ${month}` : `Not since ${month} ${day.getFullYear()}`;
}

/** A lift row's accessible name: "Bench Press, 195 lb × 8, rising"; a missing part is left out. */
export function liftRowLabel(name, setLine, word) {
  const spoken = word ? `${word.charAt(0).toLowerCase()}${word.slice(1)}` : "";
  return [name, setLine, spoken].filter(Boolean).join(", ");
}


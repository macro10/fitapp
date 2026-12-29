// Words and geometry of the Area page's "Weekly sets" chart (components/areas/WeeklySets.jsx).
// `weeklySets`: the area answer's `weekly_sets` { goal|null (Off), met|null, weeks: [{ starts_on, ends_on, sets }] },
// oldest first, the last week ends today.
import { formatShortDate, parseDay } from "./formatDate";
import { areaName } from "./setGoals";

const HEADROOM = 1.15; // the scale ends above the tallest bar and the goal line
const STUB = 3; // px: a week without sets
const MIN_BAR = 6; // px: any sets at all, taller than a stub

export const setsText = (sets) => `${sets} ${sets === 1 ? "set" : "sets"}`;

export const isMet = (week, goal) => goal != null && week.sets >= goal;

/** The text beside the title. */
export const weeklySetsStatus = ({ goal, met, weeks }) =>
  (goal == null ? `last ${weeks.length} weeks` : `goal met ${met} of ${weeks.length} weeks`);

/** "15 sets, Nov 24 to Nov 30": no year, it is always one of the last 12 weeks and the line must fit a phone. */
export function heldWeekText({ sets, starts_on, ends_on }) {
  const dayText = (day) => formatShortDate(day, parseDay(day));
  return `${setsText(sets)}, ${dayText(starts_on)} to ${dayText(ends_on)}`;
}

/** Pixel heights in a plot of `height`: one per week, and the goal line's (null = Off). */
export function barHeights(weeks, goal, height) {
  const top = Math.max(goal ?? 0, 1, ...weeks.map((week) => week.sets)) * HEADROOM;
  const y = (sets) => Math.round((sets / top) * height);
  return {
    bars: weeks.map(({ sets }) => (sets ? Math.max(MIN_BAR, y(sets)) : STUB)),
    goal: goal == null ? null : y(goal),
  };
}

/** The index of the week at `px` in a plot `width` wide. */
export const weekAt = (px, width, count) => Math.min(count - 1, Math.max(0, Math.floor((px / width) * count)));

/** The chart in one sentence or two, for screen readers. */
export function weeklySetsSummary(group, { goal, met, weeks }, now = new Date()) {
  const sets = `${areaName({ muscle_group: group })} sets per week from ${formatShortDate(weeks[0].starts_on, now)} to today: ${
    weeks.map((week) => week.sets).join(", ")}.`;
  return goal == null ? sets : `${sets} Goal ${goal}, met ${met} of ${weeks.length} weeks.`;
}

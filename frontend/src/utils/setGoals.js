// Set Goals and the Next Area on Progress: the levels, the words, and the order of what to train first.
// The order repeats the server's rule (set_goal_service.py), so that a new goal shows at once.
export const SET_GOAL_LEVELS = [
  { level: "focus", name: "Focus", goal: 14, hint: "Grow this muscle faster" },
  { level: "normal", name: "Normal", goal: 10, hint: "Steady progress" },
  { level: "maintain", name: "Maintain", goal: 6, hint: "Hold what you have" },
  { level: "off", name: "Off", goal: null, hint: "Leave this muscle out" },
];

export const areaName = ({ muscle_group: group }) => group[0].toUpperCase() + group.slice(1);
const countSets = (n) => `${n} ${n === 1 ? "set" : "sets"}`;

export const setsShort = ({ goal, recent_sets: sets }) => (goal ? Math.max(0, goal - sets) : 0);
export const isGoalMet = (group) => Boolean(group.goal) && setsShort(group) === 0;
const isJustTrained = ({ days_since: days }) => days !== null && days < 2;

/** What to train first: with a goal, not trained today or yesterday, most sets short, longest ago. Ties keep the given order. */
function trainingOrder(groups) {
  const longAgo = (g) => g.days_since ?? Number.MAX_SAFE_INTEGER;
  return [...groups].sort((a, b) => (
    Boolean(b.goal) - Boolean(a.goal)
    || isJustTrained(a) - isJustTrained(b)
    || setsShort(b) - setsShort(a)
    || longAgo(b) - longAgo(a)
  ));
}

/** The muscle balance answer with another level for one group, as the server will answer it. */
export function withLevel(balance, muscleGroup, level, suggested = false) {
  const { goal } = SET_GOAL_LEVELS.find((l) => l.level === level);
  const groups = balance.groups.map((g) => (g.muscle_group === muscleGroup ? { ...g, level, goal, suggested } : g));
  const order = trainingOrder(groups);
  const next = order.find((g) => setsShort(g) > 0 && !isJustTrained(g));
  return { ...balance, groups, order: order.map((g) => g.muscle_group), next_area: next?.muscle_group ?? null };
}

/** "3 of 6 goals met"; nothing when every group is off. */
export function goalsMetText(groups) {
  const withGoal = groups.filter((g) => g.goal);
  return withGoal.length ? `${withGoal.filter(isGoalMet).length} of ${withGoal.length} goals met` : "";
}

export const areAllGoalsMet = (groups) => groups.some((g) => g.goal) && groups.every((g) => !g.goal || isGoalMet(g));

export function areaTitle(group, nextArea) {
  const name = areaName(group);
  if (!group.goal) return `${name} is off`;
  if (group.muscle_group === nextArea) return `${name} next`;
  const short = setsShort(group);
  return short ? `${name}, ${countSets(short)} to go` : `${name} goal met`;
}

const isOnlyIndirect = ({ days_since: days, recent_sets: sets }) => days === null && sets > 0;

/** "Indirect": it only helped in other lifts, and was never the main muscle. */
export function lastTrainedText(group) {
  const { days_since: days } = group;
  if (isOnlyIndirect(group)) return "Indirect";
  if (days === null) return "Not yet";
  if (days === 0) return "Today";
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

const setsText = ({ goal, recent_sets: sets }) => (goal ? `${sets} of ${countSets(goal)}` : countSets(sets));

/** "0 of 10 sets, last done 8 days ago"; only the sets when all of them came from helping another muscle. */
export function areaSummary(group) {
  if (group.days_since !== null) return `${setsText(group)}, last done ${lastTrainedText(group).toLowerCase()}`;
  return group.recent_sets > 0 ? setsText(group) : `${setsText(group)}, not done yet`;
}

/** A row for a screen reader: "Legs, 0 of 10 sets, 8 days ago"; "Indirect" is said in full. */
export const areaRowLabel = (group) => (
  [areaName(group), setsText(group), !group.goal && "goal off", isOnlyIndirect(group) ? "only from other lifts" : lastTrainedText(group)].filter(Boolean).join(", ")
);

/** "Normal, 10 a week" */
export function setGoalText({ level }) {
  const { name, goal } = SET_GOAL_LEVELS.find((l) => l.level === level);
  return goal ? `${name}, ${goal} a week` : name;
}

/** How much of the goal is done, as a color for the body map: from gray toward green, full green only when met. */
export function areaFill(group) {
  const share = group.goal ? group.recent_sets / group.goal : 0;
  const green = isGoalMet(group) ? 100 : Math.round(share * 60);
  return `color-mix(in srgb, hsl(var(--primary)) ${green}%, hsl(var(--muted-foreground) / 0.25))`;
}

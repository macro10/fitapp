// Words of the Area page (/areas/:group): its verdict comes from the group's Muscle balance state.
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

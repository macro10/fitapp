// One line for a lift's sets (session rows, workout cards). Equal sets fold: "3 × 8 @ 195";
// uneven ones stay a dotted list grouped by weight: "8 · 8 @ 195 · 6 @ 185".
const NBSP = '\u00a0';
const hasNumber = (weight) => /\d/.test(weight);

/**
 * `sets`: [{ reps, weight }] in logged order; `weight` is the shown text without a unit ("195", "BW + 25",
 * "BW"), '' or null for none. `unit` ("lb" | "kg"): said once, after the last weight that is a number
 * ("3 × 8 @ 195 lb", "10 · 8 @ BW + 25 lb"); without it the line has no unit (a column header says it).
 * Sets without a weight beside weighted ones read "@ 0". No sets -> ''.
 */
export function setsLine(sets, { unit = '' } = {}) {
  const list = (sets || []).map((s) => ({ reps: s.reps, weight: s.weight == null ? '' : String(s.weight) }));
  if (!list.length) return '';
  const anyWeight = list.some((s) => s.weight);
  const groups = [];
  list.forEach((s) => {
    const last = groups[groups.length - 1];
    if (last && last.weight === s.weight) last.reps.push(s.reps);
    else groups.push({ weight: s.weight, reps: [s.reps] });
  });
  const shown = groups.map((g) => g.weight || (anyWeight ? '0' : ''));
  const unitAt = unit ? shown.reduce((at, w, i) => (hasNumber(w) ? i : at), -1) : -1;
  const weightOf = (i) => (shown[i] ? ` @ ${shown[i]}${i === unitAt ? `${NBSP}${unit}` : ''}` : '');
  const equal = groups.length === 1 && list.every((s) => String(s.reps) === String(list[0].reps));
  if (equal) return `${list.length} × ${list[0].reps}${weightOf(0)}`;
  return groups.map((g, i) => `${g.reps.join(' · ')}${weightOf(i)}`).join(' · ');
}

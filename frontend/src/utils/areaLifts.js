// Words and numbers of the Area page's strength part (`strength` of GET /api/analytics/areas/{group}/): one lift in
// real logged sets. A point's `value` is only its height on the scale (it can be an estimate): what is said is its set.
import { formatShortDate } from "./formatDate";
import { formatSetWeight, isBodyweight, rowFromSets } from "./setLoad";
import { convertWeight, formatWeightNumber } from "./weight";

export const PERIODS = [
  { value: "3m", label: "3M", words: "last 3 months" },
  { value: "6m", label: "6M", words: "last 6 months" },
  { value: "1y", label: "1Y", words: "last year" },
];

/** The lift the hero shows: the one tapped, else the main lift of the period; null without lifts. */
export function selectLift(strength, period, id) {
  const find = (x) => strength.lifts.find((lift) => lift.exercise_id === x);
  return find(id) || find(strength.main_lift?.[period]) || strength.lifts[0] || null;
}

const weightText = (lift, set, unit, label = true) => {
  const row = {
    ...rowFromSets([set], set.weight_unit),
    body_weight_used: set.body_weight_used, body_weight_used_unit: set.body_weight_used_unit,
    // without added weight it is the body alone, weigh-in or not
    uses_body_weight: set.uses_body_weight || !Number(set.weight),
  };
  return formatSetWeight(lift, row, 0, unit, { label });
};

/** "187.5 lb × 3", "BW + 25 lb × 8"; a lift that is compared by its reps: "20 reps at 40 lb". */
export function setText(lift, set, unit, scale) {
  if (!isBodyweight(lift)) {
    if (!Number(set.weight)) return `${set.reps} reps`;
    if (scale === "reps") return `${set.reps} reps at ${weightText(lift, set, unit)}`;
  }
  return `${weightText(lift, set, unit)} × ${set.reps}`;
}

/** 1 or -1 when both sets have a body weight and it reads differently in this unit, else 0. */
function bodyWeightMove(then, now, unit) {
  if (![then, now].every((set) => set.uses_body_weight && set.body_weight_used)) return 0;
  const [a, b] = [then, now].map((set) => formatWeightNumber(Number(set.body_weight_used), unit, set.body_weight_used_unit));
  if (a === b) return 0;
  const [from, to] = [then, now].map((set) => convertWeight(Number(set.body_weight_used), set.body_weight_used_unit, unit));
  return Math.sign(to - from);
}

/** Which way the set itself went: same weight by reps, same reps by weight, both changed by the counted change. */
function setMove(lift, { then, now, change }, unit) {
  if (weightText(lift, then, unit) === weightText(lift, now, unit)) return Math.sign(now.reps - then.reps);
  if (then.reps !== now.reps) return Math.sign(change);
  const [from, to] = [then, now].map((set) => convertWeight(Number(set.weight), set.weight_unit, unit));
  return Math.sign(to - from) || Math.sign(change);
}

/**
 * Then and now of a counted lift in this period; null for a new or older one. `same`: both sets read the same.
 * `move`: 1 up, -1 down, 0 neither, and never against the line or the percent. `body`: the body weight's move.
 */
function comparison(lift, period, unit) {
  const p = lift.periods?.[period];
  if (!p) return null;
  const thenText = setText(lift, p.then, unit, p.scale);
  const nowText = setText(lift, p.now, unit, p.scale);
  const same = thenText === nowText;
  const rise = p.points?.length ? p.points[p.points.length - 1].value - p.points[0].value : 0;
  const agrees = (move) => move * rise >= 0 && move * p.change >= 0;
  let body = p.scale === "load" ? bodyWeightMove(p.then, p.now, unit) : 0;
  if (same && !agrees(body)) body = 0;
  const move = same ? 0 : setMove(lift, p, unit);
  return { ...p, thenText, nowText, same, body, move: agrees(move) ? move : 0 };
}

const bodyWords = (body) => (body ? `, body weight ${body > 0 ? "up" : "down"}` : "");

/** The hero's large line and the line under it. */
export function heroOf(lift, period, unit) {
  const c = comparison(lift, period, unit);
  if (!c) {
    const day = formatShortDate(lift.last_day);
    return { best: setText(lift, lift.best_set, unit), line: lift.status === "new" ? `New lift, last done ${day}` : `Last done ${day}`, up: false };
  }
  const since = formatShortDate(c.then.workout_day);
  let line = `was ${c.thenText} on ${since}${bodyWords(c.body)}`;
  if (c.move) line = `${c.move > 0 ? "up" : "down"} from ${c.thenText} since ${since}`;
  else if (c.same && c.then.workout_day === c.now.workout_day) line = `done on ${since}`;
  else if (c.same) line = c.body ? `same set as ${since}${bodyWords(c.body)}` : `same as ${since}`;
  return { best: c.nowText, line, up: c.move > 0 };
}

/** "+7%", "−5%", "0%" ("+0.4%" under one percent), "new"; '' for an older lift and for other sets without a change. */
export function changePercent(lift, period, unit) {
  const c = comparison(lift, period, unit);
  if (!c) return lift.status === "new" ? "new" : "";
  if (c.same && !c.body) return "0%";
  const size = Math.abs(c.change) * 100;
  const number = Number(size < 1 ? size.toFixed(1) : Math.round(size));
  if (!number) return c.same ? "0%" : "";
  return `${c.change > 0 ? "+" : "−"}${number}%`;
}

/** A row's second line: "175 → 187.5 lb × 3", "40 lb × 16 → 20", "35 → 45 reps", else both sets in full. */
export function rowText(lift, period, unit) {
  const c = comparison(lift, period, unit);
  if (!c) return setText(lift, lift.best_set, unit);
  const now = setText(lift, c.now, unit);
  if (c.same) return now;
  const then = setText(lift, c.then, unit);
  const plain = !isBodyweight(lift);
  const weights = [c.then, c.now].filter((set) => Number(set.weight)).length;
  if (plain && !weights) return `${c.then.reps} → ${now}`;
  if (weightText(lift, c.then, unit) === weightText(lift, c.now, unit)) return `${then} → ${c.now.reps}`;
  if (c.then.reps === c.now.reps && plain && weights === 2) return `${weightText(lift, c.then, unit, false)} → ${now}`;
  return `${then} → ${now}`;
}

export function rowLabel(lift, name, period, unit) {
  const { best, line } = heroOf(lift, period, unit);
  const percent = lift.periods?.[period] ? changePercent(lift, period, unit) : "";
  return [name, best, line, percent].filter(Boolean).join(", ");
}

/** What TrendChart needs for this lift; null without a line. */
export function chartOf(lift, period, unit) {
  const p = comparison(lift, period, unit);
  if (!p?.points?.length) return null;
  const data = p.points.map((point) => {
    const set = lift.sets[point.set];
    return {
      x: point.day, day: set.workout_day, record: point.record, spoken: setText(lift, set, unit, p.scale),
      value: p.scale === "reps" ? point.value : convertWeight(point.value, "lb", unit),
    };
  });
  const last = data[data.length - 1];
  // sets that read the same have one height (55.1 lb and 25 kg)
  data.forEach((d, i) => {
    const set = lift.sets[p.points[i].set];
    const reads = d.spoken === last.spoken && !bodyWeightMove(set, p.now, unit);
    if (reads || (i === 0 && p.same && !p.body)) d.value = last.value;
  });
  const estimated = p.points.some((point) => lift.sets[point.set].reps !== p.now.reps);
  const axis = (p.scale === "load" ? `${unit} with body weight` : unit) + (estimated ? `, as sets of ${p.now.reps}` : "");
  const said = (d) => `${d.spoken} on ${formatShortDate(d.day)}`;
  const records = data.filter((d) => d.record).length;
  const words = PERIODS.find((x) => x.value === period).words;
  return {
    data, records,
    unit: p.scale === "reps" ? "reps" : axis,
    summary: `${lift.name}, ${words}: ${data.length > 1 ? `from ${said(data[0])} to ${said(last)}` : said(last)}`
      + (records ? `, ${records} new ${records === 1 ? "record" : "records"}` : ""),
  };
}

/** The five cells of "Best weight by reps"; none for a lift only logged without weight. */
export function repsCells(lift, unit) {
  const logged = lift.best_by_reps.filter(({ set }) => set);
  if (logged.length && !isBodyweight(lift) && !logged.some(({ set }) => Number(set.weight))) return [];
  return lift.best_by_reps.map(({ reps, set, record }) => {
    const range = reps.endsWith("+") ? `${reps.slice(0, -1)} or more reps` : `${reps.replace("-", " to ")} reps`;
    const cell = { reps: reps.replace("-", "–"), record: Boolean(set && record) };
    if (!set) return { ...cell, text: "–", label: `${range}: none` };
    const added = Number(set.weight);
    const number = formatWeightNumber(added, unit, set.weight_unit);
    const body = isBodyweight(lift);
    const text = !added ? (body ? "BW" : "0") : body && set.uses_body_weight ? `+${number}` : number;
    return { ...cell, text, label: `${range}: ${setText(lift, set, unit)}${record ? ", new record in the last 30 days" : ""}` };
  });
}

const ONE_OF = { arms: "an arm", legs: "a leg", shoulders: "a shoulder" };

/** "an arm exercise", "a chest exercise". */
export const anExercise = (group) => `${ONE_OF[group] || `a ${group}`} exercise`;

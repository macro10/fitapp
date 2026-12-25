// Live PR: which sets being logged beat the user's all-time bests of an exercise, by the same rules
// as the records endpoint (backend services/records_service.py): weights in lb, visibly better at 0.1
// in both lb and kg; ties never; no earlier value of a kind -> no PR of it (a first workout never has one).
// Baseline per kind: the latest PR of that kind from the records endpoint (best_e1rm for e1rm, the series
// max for distance) and the history sessions; a kind with no PR yet counts history only when it is complete.
import { KG_PER_LB, convertWeight } from './weight';
import { isBodyweight, loggedWeight, setLoad } from './setLoad';
import { isCardio } from './cardio';

export const KM_PER_UNIT = { km: 1, mi: 1.609344 };
const E1RM_MAX_REPS = 12;

const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;
const max = (a, b) => (a == null ? b : b == null ? a : Math.max(a, b));
const min = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));

/** Epley estimated 1RM (same unit as `weight`), null when not eligible. */
export function estimated1rm(weight, reps) {
  const w = Number(weight) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r < 1 || r > E1RM_MAX_REPS) return null;
  return r === 1 ? w : w * (1 + r / 30);
}

/** `curLb` > `prevLb` as shown (0.1) in either Weight Unit. */
export function beatsWeight(curLb, prevLb) {
  return [1, KG_PER_LB].every((f) => round1(curLb * f) > round1(prevLb * f));
}

const setCount = (row) => {
  const reps = row?.reps_per_set || [];
  return row?.sets == null ? reps.length : Math.min(Math.max(0, row.sets), reps.length);
};

/** One row's bests: { heaviest, reps, added, e1rm } in lb / reps, { km, spk } for a cardio entry. */
function rowBests(exercise, row) {
  const b = {};
  const bodyweight = isBodyweight(exercise);
  const hasBw = Number(row?.body_weight_used) > 0;
  for (let i = 0; i < setCount(row); i += 1) {
    const reps = Number(row.reps_per_set[i]) || 0;
    if (reps < 1) continue;
    const lb = setLoad(exercise, row, i);
    if (lb > 0) b.heaviest = max(b.heaviest, lb);
    b.reps = max(b.reps, reps);
    const added = convertWeight(loggedWeight(row, i) ?? 0, row.weight_unit || 'lb', 'lb');
    if (bodyweight && hasBw && added > 0) b.added = max(b.added, added);
    b.e1rm = max(b.e1rm, estimated1rm(lb, reps));
  }
  const km = Number(row?.distance) * (KM_PER_UNIT[row?.distance_unit] || NaN);
  if (km > 0 && row?.duration_sec) {
    b.km = km;
    b.spk = row.duration_sec / km;
  }
  return b;
}

const latestPr = (prs, kind) => {
  const of = (prs || []).filter((p) => p.kind === kind && p.value != null);
  return of.length ? of[of.length - 1] : null;
};

/**
 * All-time bests of an exercise: { heaviest, reps, added, e1rm (lb), km, spk } (null = unknown: no mark of it),
 * or null without records. `historyComplete`: `sessions` hold every earlier session of the exercise.
 */
export function liveBests(exercise, records, sessions = [], historyComplete = false) {
  if (!records || !exercise) return null;
  const hist = {};
  (sessions || []).forEach((s) => {
    const b = rowBests(exercise, s);
    ['heaviest', 'reps', 'added', 'e1rm', 'km'].forEach((k) => { hist[k] = max(hist[k], b[k]); });
    hist.spk = min(hist.spk, b.spk);
  });
  const from = (prValue, histValue, pick = max) => (prValue != null
    ? pick(prValue, histValue)
    : historyComplete ? (histValue ?? null) : null);
  const prKm = latestPr(records.prs, 'distance');
  const prPace = latestPr(records.prs, 'pace');
  // a session without a distance has a null value
  const kms = records.series_unit === 'km' ? (records.series || []).filter((p) => p.value != null).map((p) => Number(p.value)) : [];
  const seriesKm = kms.length ? Math.max(...kms) : null;
  return {
    heaviest: from(latestPr(records.prs, 'heaviest')?.value, hist.heaviest),
    reps: from(latestPr(records.prs, 'reps')?.value, hist.reps),
    added: from(latestPr(records.prs, 'added')?.value, hist.added),
    e1rm: from(records.best_e1rm?.value, hist.e1rm),
    km: from(max(prKm && prKm.value * KM_PER_UNIT[prKm.unit], seriesKm), hist.km),
    spk: from(prPace && prPace.value / KM_PER_UNIT[prPace.unit], hist.spk, min),
  };
}

/** The PR kinds a row (sets being logged, or a cardio entry) reaches against `bests`; [] without bests. */
export function rowPrKinds(exercise, row, bests) {
  if (!bests || !row) return [];
  const b = rowBests(exercise, row);
  const kinds = [];
  const beats = (kind, cur, best) => cur != null && best != null && beatsWeight(round2(cur), best) && kinds.push(kind);
  if (isCardio(exercise)) {
    const unit = row.distance_unit;
    if (b.km != null && bests.km != null && round2(Number(row.distance)) > round2(bests.km / KM_PER_UNIT[unit])) kinds.push('distance');
    if (b.spk != null && bests.spk != null
      && Math.round(b.spk * KM_PER_UNIT[unit]) < Math.round(bests.spk * KM_PER_UNIT[unit])) kinds.push('pace');
    return kinds;
  }
  if (isBodyweight(exercise)) {
    if (b.reps != null && bests.reps != null && b.reps > bests.reps) kinds.push('reps');
    beats('added', b.added, bests.added);
  } else {
    beats('heaviest', b.heaviest, bests.heaviest);
  }
  beats('e1rm', b.e1rm, bests.e1rm);
  return kinds;
}

/** The PR kinds of set `i` of a row. */
export function setPrKinds(exercise, row, i, bests) {
  const one = {
    ...row,
    sets: 1,
    reps_per_set: [(row?.reps_per_set || [])[i]],
    weights_per_set: [(row?.weights_per_set || [])[i]],
  };
  return rowPrKinds(exercise, one, bests);
}

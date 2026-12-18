import { sessionSets } from './exerciseHistory';
import { isBodyweight } from './setLoad';
import { convertWeight, formatWeightNumber, normalizeUnit, snapToStep } from './weight';

export const MAX_WEIGHT = 1000;
export const MAX_REPS = 30;
export const WEIGHT_STEPS = [2.5, 5];

// Per Weight Unit: wheel steps (smallest first; the largest is the default), max and default weight.
const UNIT_WHEEL = {
  lb: { steps: [0.5, 2.5, 5], max: MAX_WEIGHT, defaultWeight: 45 },
  kg: { steps: [0.5, 1.25, 2.5], max: 500, defaultWeight: 20 },
};
const wheel = (unit) => UNIT_WHEEL[normalizeUnit(unit)];

/** The weight step choices for `unit`: lb [0.5, 2.5, 5], kg [0.5, 1.25, 2.5]. */
export const weightSteps = (unit = 'lb') => wheel(unit).steps;
/** The default (largest) step: lb 5, kg 2.5. */
export const defaultStep = (unit = 'lb') => wheel(unit).steps.at(-1);
/** The wheel's max weight: lb 1000, kg 500. */
export const maxWeight = (unit = 'lb') => wheel(unit).max;
/** Starting weight with no history: lb 45, kg 20. */
export const defaultWeight = (unit = 'lb') => wheel(unit).defaultWeight;

const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);

/**
 * Weight snapped to a multiple of `step` (default: the unit's smallest) within 0–max for `unit`;
 * null if not a number (null counts as 0).
 */
export function snapWeight(weight, step, unit = 'lb') {
  return snapToStep(weight === null ? 0 : weight, step ?? weightSteps(unit)[0], { min: 0, max: maxWeight(unit) });
}

/** Reps clamped to what the wheel shows (1–MAX_REPS); null if not a number. */
export function clampReps(reps) {
  const n = Number(reps);
  if (!Number.isFinite(n)) return null;
  return clamp(Math.round(n), 1, MAX_REPS);
}

/**
 * The step a weight can be shown with: keeps `preferred` if the weight is on its grid,
 * else the unit's largest step whose grid it is on (the smallest if none).
 */
export function stepFor(weight, preferred = defaultStep('lb'), unit = 'lb') {
  if (weight % preferred === 0) return preferred;
  const steps = weightSteps(unit);
  return [...steps].reverse().find((s) => weight % s === 0) ?? steps[0];
}

/** Weight moved by `delta` (±step), clamped to 0–max for `unit`. */
export function nudgeWeight(weight, delta, unit = 'lb') {
  return clamp(weight + delta, 0, maxWeight(unit));
}

/**
 * `session` with its weights converted from its `weight_unit` (missing = lb) into `unit` and
 * snapped to the unit's default step (135 lb → 60 kg); null weights stay null.
 */
export function sessionInUnit(session, unit = 'lb') {
  if (!session) return session;
  const from = normalizeUnit(session.weight_unit);
  const to = normalizeUnit(unit);
  if (from === to) return session;
  return {
    ...session,
    weight_unit: to,
    weights_per_set: (session.weights_per_set || []).map((w) =>
      (w === null || w === undefined || w === '' ? w : snapWeight(convertWeight(w, from, to), defaultStep(to), to))),
  };
}

/**
 * Wheel prefill for set `index` (0-based). Priority:
 * last session's set at the same index → last session's last set → `fallback`.
 * A past set without a weight keeps the fallback weight.
 */
export function prefillSet(lastSession, index, fallback) {
  const sets = sessionSets(lastSession);
  const past = sets[index] ?? sets[sets.length - 1];
  if (!past) return { reps: fallback.reps, weight: fallback.weight };
  return { reps: past.reps, weight: past.weight ?? fallback.weight };
}

/** "last 10×145" for last session's set at `index`, or null when there is none. */
export function lastSetLabel(lastSession, index, unit = 'lb', exercise = null) {
  const s = sessionSets(lastSession)[index];
  if (!s) return null;
  if (isBodyweight(exercise) && lastSession?.body_weight_used != null) {
    return s.weight ? `last ${s.reps}×BW+${formatWeightNumber(s.weight, unit, normalizeUnit(lastSession?.weight_unit))}` : `last ${s.reps}×BW`;
  }
  return s.weight === null ? `last ${s.reps}` : `last ${s.reps}×${formatWeightNumber(s.weight, unit, normalizeUnit(lastSession?.weight_unit))}`;
}

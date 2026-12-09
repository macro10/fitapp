import { sessionSets } from './exerciseHistory';
import { formatWeightNumber, snapToStep } from './weight';

export const MAX_WEIGHT = 1000;
export const MAX_REPS = 30;
export const WEIGHT_STEPS = [2.5, 5];

const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);

/** Weight snapped to a multiple of `step` (default 2.5) within 0–MAX_WEIGHT; null if not a number (null counts as 0). */
export function snapWeight(weight, step = 2.5) {
  return snapToStep(weight === null ? 0 : weight, step, { min: 0, max: MAX_WEIGHT });
}

/** Reps clamped to what the wheel shows (1–MAX_REPS); null if not a number. */
export function clampReps(reps) {
  const n = Number(reps);
  if (!Number.isFinite(n)) return null;
  return clamp(Math.round(n), 1, MAX_REPS);
}

/** The step a weight can be shown with: keeps `preferred` if the weight is on its grid, else 2.5. */
export function stepFor(weight, preferred = 5) {
  return weight % preferred === 0 ? preferred : 2.5;
}

/** Weight moved by `delta` (±step), clamped to 0–MAX_WEIGHT. */
export function nudgeWeight(weight, delta) {
  return clamp(weight + delta, 0, MAX_WEIGHT);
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
export function lastSetLabel(lastSession, index, unit = 'lb') {
  const s = sessionSets(lastSession)[index];
  if (!s) return null;
  return s.weight === null ? `last ${s.reps}` : `last ${s.reps}×${formatWeightNumber(s.weight, unit)}`;
}

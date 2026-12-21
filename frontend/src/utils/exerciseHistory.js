import { loggedWeight, rowVolume } from './setLoad';

export const HISTORY_ROW_LIMIT = 20;

const toNumber = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/**
 * { reps, weight, index } per set (weight as logged); sets without valid reps are dropped,
 * missing weight = null.
 */
export function sessionSets(session) {
  const reps = session?.reps_per_set || [];
  return reps
    .map((r, index) => ({ reps: toNumber(r), weight: loggedWeight(session, index), index }))
    .filter((s) => Number.isFinite(s.reps));
}


/** Σ reps × load over every set (sets without a weight count as 0), in lb. */
export function sessionVolume(session, exercise = null) {
  return rowVolume(exercise, { ...session, sets: null });
}

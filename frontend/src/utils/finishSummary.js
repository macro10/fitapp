// Pure helpers for the finish summary screen (comparison with the last similar workout).
// PRs come from the records endpoint (backend is the single source of truth).
import { isCardioEntry } from './cardio';

const KM_PER_UNIT = { km: 1, mi: 1.609344 };

/** Distance converted to `toUnit` (mi|km), or null when missing/invalid/non-positive. */
export function convertDistance(distance, fromUnit, toUnit) {
  const d = Number(distance);
  if (distance == null || !Number.isFinite(d) || d <= 0 || !KM_PER_UNIT[fromUnit] || !KM_PER_UNIT[toUnit]) return null;
  return (d * KM_PER_UNIT[fromUnit]) / KM_PER_UNIT[toUnit];
}

const normName = (name) => (name || '').trim().toLowerCase();

/**
 * The most recent other workout with the same name (trimmed, case-insensitive) dated
 * before `workout`, or null.
 */
export function findPreviousWorkout(workouts = [], workout) {
  const name = normName(workout?.name);
  if (!name) return null;
  const at = new Date(workout.date).getTime();
  let best = null;
  (workouts || []).forEach((w) => {
    if (!w || w.id === workout.id || normName(w.name) !== name) return;
    const t = new Date(w.date).getTime();
    if (!Number.isFinite(t) || (Number.isFinite(at) && t >= at)) return;
    if (!best || t > best.t) best = { w, t };
  });
  return best ? best.w : null;
}

/** Volume change vs a previous volume: { delta, percent } (percent null when previous is 0). */
export function compareVolume(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  return { delta: cur - prev, percent: prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null };
}

const performedOf = (workout) =>
  Array.isArray(workout?.performed_exercises) ? workout.performed_exercises : [];

/** A workout whose performed exercises are all cardio entries (at least one). */
export function isCardioOnlyWorkout(workout) {
  const pes = performedOf(workout);
  return pes.length > 0 && pes.every(isCardioEntry);
}

/** Total cardio distance of a workout in `unit`, or null when no entry has a distance. */
function totalDistance(workout, unit) {
  const ds = performedOf(workout)
    .filter(isCardioEntry)
    .map((pe) => convertDistance(pe.distance, pe.distance_unit, unit))
    .filter((d) => d != null);
  return ds.length ? ds.reduce((a, b) => a + b, 0) : null;
}

/**
 * "vs last" of two cardio-only workouts (with performed_exercises): total duration change
 * { delta (sec), percent } and, when both have a distance, { delta, unit } in the unit of the
 * current workout's first distance. null when either workout isn't cardio-only.
 */
export function compareCardio(current, previous) {
  if (!isCardioOnlyWorkout(current) || !isCardioOnlyWorkout(previous)) return null;
  const sumSec = (w) => performedOf(w).reduce((t, pe) => t + (Number(pe.duration_sec) || 0), 0);
  const duration = compareVolume(sumSec(current), sumSec(previous));
  const unit = performedOf(current).find((pe) => convertDistance(pe.distance, pe.distance_unit, 'km') != null)?.distance_unit;
  const cur = unit ? totalDistance(current, unit) : null;
  const prev = unit ? totalDistance(previous, unit) : null;
  const distance = cur != null && prev != null ? { delta: cur - prev, unit } : null;
  return { duration, distance };
}

/** Duration ms → "47 min", "1 h 05 min", "<1 min"; null for missing/invalid/negative. */
export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms)) || Number(ms) < 0) return null;
  const mins = Math.floor(Number(ms) / 60000);
  if (mins < 1) return '<1 min';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

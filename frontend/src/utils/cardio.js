// Cardio (Exercise Kind) helpers: the kind of an exercise, and display of a Cardio Entry
// ({ duration_sec, distance?, distance_unit? }) as "30:00 · 3.1 mi · 9:40/mi".

export const DISTANCE_UNITS = ['mi', 'km'];

/** Exercise Kind: an exercise in the `cardio` category is Cardio, anything else Strength. */
export const isCardio = (exercise) => exercise?.category === 'cardio';

/** A performed exercise / draft entry holding a cardio entry (it has a duration). */
export const isCardioEntry = (entry) => entry?.duration_sec != null;

/** Seconds → "9:05", "30:00", "1:05:00" (hours only when ≥ 60 min). '' for missing/invalid. */
export function formatDuration(totalSec) {
  const n = Number(totalSec);
  if (totalSec == null || !Number.isFinite(n) || n < 0) return '';
  const s = Math.round(n);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** 3.1 → "3.1", 5 → "5", 3.14159 → "3.14". */
export const formatDistance = (distance) => String(Math.round(Number(distance) * 100) / 100);

/** Pace "9:40/mi" (duration per unit of distance), or '' when distance is missing/0. */
export function formatPace(durationSec, distance, unit) {
  const d = Number(distance);
  const t = Number(durationSec);
  if (!unit || !Number.isFinite(d) || d <= 0 || !Number.isFinite(t) || t <= 0) return '';
  return `${formatDuration(t / d)}/${unit}`;
}

/** "30:00 · 3.1 mi · 9:40/mi", or just "30:00" without a distance. */
export function formatCardioLine(entry) {
  const parts = [formatDuration(entry?.duration_sec)];
  const pace = formatPace(entry?.duration_sec, entry?.distance, entry?.distance_unit);
  if (pace) parts.push(`${formatDistance(entry.distance)} ${entry.distance_unit}`, pace);
  return parts.filter(Boolean).join(' · ');
}

/** Typed duration → seconds: "30" (minutes), "29:30" (m:ss), "1:05:00" (h:mm:ss); null if invalid. */
export function parseDuration(text) {
  const parts = String(text ?? '').trim().split(':');
  if (!parts[0] || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.length === 1) return nums[0] * 60;
  if (nums.slice(1).some((n) => n > 59)) return null;
  return nums.reduce((total, n) => total * 60 + n, 0);
}

// Last-used distance unit across cardio entries (client-side; there is no global unit preference).
export const LAST_DISTANCE_UNIT_KEY = 'cardioLastDistanceUnit';

/** The distance unit used last, else 'mi'. */
export function getLastDistanceUnit() {
  try {
    const unit = localStorage.getItem(LAST_DISTANCE_UNIT_KEY);
    return DISTANCE_UNITS.includes(unit) ? unit : 'mi';
  } catch {
    return 'mi';
  }
}

export function rememberDistanceUnit(unit) {
  if (!DISTANCE_UNITS.includes(unit)) return;
  try { localStorage.setItem(LAST_DISTANCE_UNIT_KEY, unit); } catch { /* storage unavailable */ }
}

/**
 * Cardio form values from a past session (exercise history API shape), or null when it holds
 * no cardio entry. Distance and unit come only together.
 */
export function cardioPrefill(session) {
  const duration = Number(session?.duration_sec);
  if (session?.duration_sec == null || !Number.isFinite(duration) || duration <= 0) return null;
  const distance = Number(session.distance);
  const hasDistance = session.distance != null && Number.isFinite(distance) && distance > 0 &&
    DISTANCE_UNITS.includes(session.distance_unit);
  return {
    duration_sec: duration,
    distance: hasDistance ? distance : null,
    distance_unit: hasDistance ? session.distance_unit : null,
  };
}

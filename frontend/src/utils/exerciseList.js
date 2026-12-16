// Exercise selector list helpers: filtering, Recent + A–Z sections, row subtitles.

import { isCardio } from './cardio';
import { parseDay } from './formatDate';

const DAY_MS = 24 * 60 * 60 * 1000;

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** Compact "last done" label of a Workout Day: "Today", "1d", "6d", "3w", "4mo", "2y"; '' when never done. */
export function formatAgo(day, now = Date.now()) {
  if (!day) return '';
  const start = (t) => { const d = parseDay(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((start(now) - start(day)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days < 7) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

/** Selector filter group: 'cardio' for Cardio exercises, else the muscle group. */
export const exerciseGroup = (exercise) => (isCardio(exercise) ? 'cardio' : exercise?.muscle_group);

/** Row subtitle: "Arms · Barbell · 2d" / "Cardio · 2d" (missing parts are skipped). */
export function exerciseSubtitle(exercise, lastDay, now = Date.now()) {
  return [capitalize(exerciseGroup(exercise)), capitalize(exercise?.equipment), formatAgo(lastDay, now)]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Filter by search text + muscle groups (empty set = all), then split into
 * `recent` (done before, most recent first, capped) and `all` (A–Z, everything matching).
 */
export function buildExerciseSections({ exercises, search = '', groups, lastCompletedMap = {}, recentLimit = 5 }) {
  const q = search.trim().toLowerCase();
  const matching = (exercises || []).filter((e) => {
    const matchesText = !q || (e.name || '').toLowerCase().includes(q);
    const matchesGroup = !groups || groups.size === 0 || groups.has(exerciseGroup(e));
    return matchesText && matchesGroup;
  });
  const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
  const all = [...matching].sort((a, b) => collator.compare(a.name || '', b.name || ''));
  const recent = matching
    .filter((e) => lastCompletedMap[e.id])
    .sort((a, b) => lastCompletedMap[b.id] - lastCompletedMap[a.id])
    .slice(0, recentLimit);
  return { recent, all };
}

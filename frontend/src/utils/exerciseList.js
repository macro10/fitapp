// Exercise selector list helpers: filtering, Recent + A–Z sections, row subtitles.

const DAY_MS = 24 * 60 * 60 * 1000;

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** Compact "last done" label: "Today", "1d", "6d", "3w", "4mo", "2y"; '' when never done. */
export function formatAgo(ts, now = Date.now()) {
  if (!ts) return '';
  const start = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((start(now) - start(ts)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days < 7) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

/** Row subtitle: "Arms · Barbell · 2d" (missing parts are skipped). */
export function exerciseSubtitle(exercise, lastTs, now = Date.now()) {
  return [capitalize(exercise?.muscle_group), capitalize(exercise?.equipment), formatAgo(lastTs, now)]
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
    const matchesGroup = !groups || groups.size === 0 || groups.has(e.muscle_group);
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

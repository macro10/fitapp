// Home list helpers: group completed workouts by the ISO week (Mon–Sun) of their Workout Day with
// header stats, short relative-day labels for rows, and draft elapsed time.
import { formatShortDate, parseDay } from './formatDate';
import { formatVolume } from './weight';
import { workoutCardioSec } from './workoutSummary';

const DAY_MS = 86400000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Local midnight of the Monday that starts the week containing `date`. */
export function weekStart(date) {
  const d = startOfDay(parseDay(date));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Calendar days from `date` to `now` (local), e.g. 0 = same day, 1 = yesterday. */
const daysAgo = (date, now) =>
  Math.round((startOfDay(now) - startOfDay(parseDay(date))) / DAY_MS);

/** "This week" / "Last week" / "Week of Nov 24" (year added when not the current year). */
export function weekLabel(start, now = new Date()) {
  const diffWeeks = Math.round((weekStart(now) - start) / (7 * DAY_MS));
  if (diffWeeks === 0) return 'This week';
  if (diffWeeks === 1) return 'Last week';
  return `Week of ${formatShortDate(ymd(start), now)}`;
}

/** "This week · 3 workouts · 22.1k lb" */
export function weekHeaderText(group, unit = 'lb') {
  const n = group.count;
  return `${group.label} · ${n} ${n === 1 ? 'workout' : 'workouts'} · ${formatVolume(group.volume, unit, { label: true })}`;
}

/**
 * Workouts (any order) → week groups, newest week first, workouts newest first within a week:
 * [{ key, label, count, volume, workouts }]. Missing/invalid days are skipped.
 */
export function groupWorkoutsByWeek(workouts, now = new Date()) {
  const groups = new Map();
  const valid = (workouts || []).filter((w) => w && w.workout_day && !Number.isNaN(parseDay(w.workout_day).getTime()));
  const sorted = [...valid].sort((a, b) => new Date(b.date) - new Date(a.date));
  for (const w of sorted) {
    const start = weekStart(w.workout_day);
    const key = ymd(start);
    if (!groups.has(key)) {
      groups.set(key, { key, label: weekLabel(start, now), count: 0, volume: 0, workouts: [] });
    }
    const g = groups.get(key);
    g.workouts.push(w);
    g.count += 1;
    g.volume += Number(w.total_volume) || 0;
  }
  // after travel a later workout can have an earlier day, so order the weeks themselves
  return [...groups.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Label of a Workout Day: "Today", "Yesterday", weekday within the last 6 days, else "Nov 28". */
export function relativeDay(day, now = new Date()) {
  const d = parseDay(day);
  if (Number.isNaN(d.getTime())) return '';
  const n = daysAgo(d, now);
  if (n < 0) return formatShortDate(ymd(d), now);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 7) return WEEKDAYS[d.getDay()];
  return formatShortDate(ymd(d), now);
}

/** Time since `start`: "now", "23m", "1h 05m", "3d". */
export function formatElapsed(start, now = new Date()) {
  const ms = new Date(now) - new Date(start);
  if (Number.isNaN(ms)) return '';
  const mins = Math.max(0, Math.floor(ms / 60000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${String(mins % 60).padStart(2, '0')}m`;
  return `${Math.floor(hours / 24)}d`;
}

/** "Good morning" (before noon) / "Good afternoon" (before 6pm) / "Good evening". */
export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * This week at a glance for the Home hero:
 * { count, volume, lastCount, days: [{ letter, name, active, isToday, isFuture }] } (Mon–Sun).
 * `lastCount` = workouts in the previous week. Missing/invalid dates are skipped.
 */
export function weekActivity(workouts, now = new Date()) {
  const start = weekStart(now);
  const todayIdx = daysAgo(start, now);
  const days = DAY_LETTERS.map((letter, i) => ({
    letter, name: DAY_NAMES[i], active: false, isToday: i === todayIdx, isFuture: i > todayIdx,
  }));
  let count = 0;
  let volume = 0;
  let lastCount = 0;
  for (const w of workouts || []) {
    if (!w || !w.workout_day) continue;
    const d = parseDay(w.workout_day);
    if (Number.isNaN(d.getTime())) continue;
    const idx = -daysAgo(d, start); // days after this week's Monday
    if (idx >= 0 && idx < 7) {
      days[idx].active = true;
      count += 1;
      volume += Number(w.total_volume) || 0;
    } else if (idx >= -7 && idx < 0) {
      lastCount += 1;
    }
  }
  return { count, volume, lastCount, days };
}

const MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
const GROUP_ALIASES = { shoulder: 'shoulders', arm: 'arms', leg: 'legs' };

/** Muscle groups named in an auto-generated workout name: "Chest and Arms Workout" → ['chest', 'arms']. */
export function muscleGroupsFromName(name) {
  const words = String(name || '').toLowerCase().match(/[a-z]+/g) || [];
  const found = [];
  for (const word of words) {
    const g = GROUP_ALIASES[word] || word;
    if (MUSCLE_GROUPS.includes(g) && !found.includes(g)) found.push(g);
  }
  return found;
}

/** Home "Cardio" chip: the workout has a cardio row, or its name says Cardio ("Cardio Workout"). */
export function workoutHasCardio(workout) {
  if (!workout) return false;
  return /\bcardio\b/i.test(String(workout.name || '')) || workoutCardioSec(workout) > 0;
}

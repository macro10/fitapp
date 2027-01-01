// The words and the shape of one post on the Feed.
import { toDateKey } from './bodyWeight';
import { cardioText } from './workoutSummary';
import { relativeDay } from './workoutWeeks';

// relativeDay's words as they read within a line
const IN_A_LINE = {
  Today: 'today', Yesterday: 'yesterday',
  Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday',
};

export const friendWorkoutPath = (workoutId) => `/friends/workouts/${workoutId}`;

/**
 * When a workout was, within a line: "just now", "12 min ago", "5 h ago" today, else "yesterday", "Sunday", "Dec 1" by its
 * Workout Day. Saved on another day than its own, or without `saved_at` (the server sends it, rounded down to the
 * minute, only for fresh workouts): just "today".
 */
export function postTime({ workout_day: day, saved_at: savedAt }, now = new Date()) {
  if (!day) return '';
  const saved = new Date(savedAt ?? NaN);
  if (day === toDateKey(now) && !Number.isNaN(saved.getTime()) && toDateKey(saved) === day) {
    const min = Math.floor((now - saved) / 60000);
    if (min < 1) return 'just now';
    return min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ago`;
  }
  const text = relativeDay(day, now);
  return IN_A_LINE[text] ?? text;
}

/** A record's value as its large part and the rest under it: "275 lb × 5" → 275 and "lb × 5"; "BW + 25 lb" → "BW + 25" and "lb". */
export function splitValue(text) {
  const [, big, rest] = text.match(/^((?:BW \+ )?[\d.,:]+)\s*(.*)$/) || [null, text, ''];
  return { big, rest };
}

/** The size of a workout without sets: "30 min"; its title already says cardio. */
export const cardioOnlyText = (item) => cardioText(item).replace(/ cardio$/, '');

/** "+10 lb" → "up 10 lb"; "20 sec/km faster" stays. */
export const gainWords = (gain) => gain.replace(/^\+/, 'up ');

/** Whether a workout is a routine line, not a full post. */
export const isLine = (item) => !(item.headline || item.comment_count > 0 || item.kudos_count > 0);

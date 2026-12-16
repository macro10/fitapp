// Words and days for the Habit Goal card. `goal` is the /api/habit-goal/ response, `today` a 'YYYY-MM-DD' local date.
import { parseDay } from './formatDate';
import { weekActivity } from './workoutWeeks';

/** The week's days, Mon-Sun: [{ letter, name, active (trained), isToday, isFuture }]. */
export function goalWeekDays(goal, today) {
  return weekActivity(goal.week.workout_days.map((workout_day) => ({ workout_day })), parseDay(today)).days;
}

const dayCount = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

function lastChanceLine(days) {
  const left = days.filter((d) => !d.active && (d.isToday || d.isFuture));
  if (left.length === 1) {
    return `Train ${left[0].isToday ? 'today' : `on ${left[0].name}`} and you've hit your week.`;
  }
  const from = left[0]?.isToday ? '' : ' from tomorrow';
  return `Train each day${from} through Sunday, ${dayCount(left.length)} in all.`;
}

/** { title, line } for the Week Status. A missed week gets only its count. */
export function weekWords(goal, days) {
  const { status, done } = goal.week;
  const needed = goal.days_per_week - done;
  switch (status) {
    case 'done':
      return { title: 'You hit your week', line: `${dayCount(done)} trained this week.` };
    case 'on_track':
      return {
        title: "You're on track",
        line: `${needed === 1 ? 'One more day' : `${needed} more days`} by Sunday and you've hit your week.`,
      };
    case 'last_chance':
      return { title: 'Still doable', line: lastChanceLine(days) };
    default:
      return { title: null, line: `${done} of ${goal.days_per_week} this week` };
  }
}

/** "3 a week from Monday" / "No weekly goal from Monday"; null without a pending change. */
export function pendingText(pending) {
  if (!pending) return null;
  return pending.days_per_week === null ? 'No weekly goal from Monday' : `${pending.days_per_week} a week from Monday`;
}

// "Not now" on the setup card, per user on this device
const hiddenKey = (username) => `habitGoalSetupHidden:${username || ''}`;

export function isSetupHidden(username) {
  try { return localStorage.getItem(hiddenKey(username)) === '1'; } catch { return false; }
}

export function rememberSetupHidden(username) {
  try { localStorage.setItem(hiddenKey(username), '1'); } catch { /* storage unavailable */ }
}

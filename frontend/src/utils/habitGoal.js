// Words and days for the Habit Goal card. `goal` is the /api/habit-goal/ response, `today` a 'YYYY-MM-DD' local date.
import { daysBefore, toDateKey } from './bodyWeight';
import { formatShortDate, parseDay } from './formatDate';
import { weekActivity, weekStart } from './workoutWeeks';

export const GOAL_QUESTION = 'How many days a week do you want to train?';

export const setupText = (suggested) =>
  `${suggested ? `You've averaged about ${suggested} a week lately. ` : ''}Start with something you can keep.`;

/** The week's days, Mon-Sun: [{ letter, name, active (trained), isToday, isFuture }]. */
export function goalWeekDays(goal, today) {
  return weekActivity(goal.week.workout_days.map((workout_day) => ({ workout_day })), parseDay(today)).days;
}

// Breaks are less than a year away, so their dates go without the year
const shortDay = (dateKey) => formatShortDate(dateKey, parseDay(dateKey));

export const weekCount = (n) => `${n} ${n === 1 ? 'week' : 'weeks'}`;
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
    case 'break': {
      const safe = goal.streak?.current > 0 ? ' Your streak is safe.' : '';
      return { title: 'On a break', line: `Back on Monday, ${shortDay(daysBefore(goal.break.ends_on, -1))}.${safe}` };
    }
    default:
      return { title: null, line: `${done} of ${goal.days_per_week} this week` };
  }
}

/** "3 a week from Monday" / "No weekly goal from Monday"; null without a pending change. */
export function pendingText(pending) {
  if (!pending) return null;
  return pending.days_per_week === null ? 'No weekly goal from Monday' : `${pending.days_per_week} a week from Monday`;
}

/** [{ value, label }]: the Streak (the longest when there is none now) and the recent weeks, each only if there is one. */
export function streakFacts(streak) {
  if (!streak) return [];
  const { current, longest, forgiven, recent } = streak;
  const facts = [];
  if (current > 0) {
    facts.push({ value: weekCount(current), label: forgiven > 0 ? `Streak, ${weekCount(forgiven)} forgiven` : 'Streak' });
  } else if (longest > 0) {
    facts.push({ value: weekCount(longest), label: 'Longest streak' });
  }
  if (recent.of > 0) facts.push({ value: `${recent.met} of ${recent.of}`, label: 'Recent weeks on goal' });
  return facts;
}

const MAX_BREAK_WEEKS = 4;
const LATER_MONDAYS = 8;

/** "On a break until Jan 3" while it runs, "Break from Dec 21 to Jan 3" before. */
export function breakText(brk, today) {
  const end = shortDay(brk.ends_on);
  return brk.starts_on <= today ? `On a break until ${end}` : `Break from ${shortDay(brk.starts_on)} to ${end}`;
}

/** Whole weeks of a Break that are over. */
export function weeksPassed(brk, today) {
  const days = (weekStart(today) - parseDay(brk.starts_on)) / 86400000;
  return Math.max(0, Math.round(days / 7));
}

/** Lengths to choose from; for a running Break (`brk`) only those that keep it running this week. */
export function breakLengths(brk, today) {
  const passed = brk ? weeksPassed(brk, today) : 0;
  return Array.from({ length: MAX_BREAK_WEEKS - passed }, (_, i) => passed + 1 + i);
}

/** Mondays a Break can start on: this week's and the next eight, as [{ value: 'YYYY-MM-DD', label }]. */
export function breakStarts(today) {
  const monday = toDateKey(weekStart(today));
  return Array.from({ length: LATER_MONDAYS + 1 }, (_, i) => {
    const value = daysBefore(monday, -7 * i);
    const name = ['This week', 'Next week'][i];
    return { value, label: name ? `${name} (${shortDay(value)})` : shortDay(value) };
  });
}

/** "Monday, Dec 21 to Sunday, Jan 3. Back on Monday, Jan 4." */
export function breakDatesText(startsOn, weeks) {
  const back = daysBefore(startsOn, -7 * weeks);
  return `Monday, ${shortDay(startsOn)} to Sunday, ${shortDay(daysBefore(back, 1))}. Back on Monday, ${shortDay(back)}.`;
}

/** Why a Break was not saved: the server's own words when it has them for the user. */
export function breakErrorText(err) {
  const error = err?.response?.data?.error;
  const field = Object.values(error?.fields || {}).flat()[0];
  return field || (error?.code === 'break_over' && error.message) || "Couldn't save. Please try again.";
}

// "Not now" on the setup card, per user on this device
const hiddenKey = (username) => `habitGoalSetupHidden:${username || ''}`;

export function isSetupHidden(username) {
  try { return localStorage.getItem(hiddenKey(username)) === '1'; } catch { return false; }
}

export function rememberSetupHidden(username) {
  try { localStorage.setItem(hiddenKey(username), '1'); } catch { /* storage unavailable */ }
}

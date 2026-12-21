// Words, numbers and days of a Sunday recap. `recap` is the /api/recaps/{monday}/ response.
import { addDays, format, isSameMonth } from 'date-fns';
import { toDateKey } from './bodyWeight';
import { headlineText } from './feed';
import { formatDuration } from './finishSummary';
import { parseDay } from './formatDate';
import { formatGoalTarget } from './strengthGoal';
import { formatVolume } from './weight';
import { weekActivity } from './workoutWeeks';

export const recapPath = (monday) => `/recap/${monday}`;

/** "Dec 14–20" / "Nov 30–Dec 6", with the year when it isn't this one. */
export function weekDates(monday, now = new Date()) {
  const start = parseDay(monday);
  const end = addDays(start, 6);
  const year = end.getFullYear() === now.getFullYear() ? '' : `, ${end.getFullYear()}`;
  return `${format(start, 'MMM d')}–${format(end, isSameMonth(start, end) ? 'd' : 'MMM d')}${year}`;
}

const dayCount = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** A reached goal's target: "225 lb × 5", "+45 lb × 5", "BW × 10". */
export const reachedTarget = (goal, unit) =>
  formatGoalTarget({ ...goal, exercise: { body_weight_share: goal.is_bodyweight ? 100 : null } }, unit);

/** The best thing of the week: { title, line }; `line` may be ''. */
export function leadWords(lead, unit) {
  switch (lead.kind) {
    case 'record': {
      const { value, what } = headlineText(lead.record, unit);
      return { title: value, line: `${lead.record.exercise_name}, ${what}` };
    }
    case 'goal_reached':
      return { title: 'Goal reached', line: `${lead.goal.exercise_name} ${reachedTarget(lead.goal, unit)}` };
    case 'habit_goal':
      return { title: `You hit your goal of ${dayCount(lead.days_per_week)}`, line: '' };
    default:
      return { title: `${dayCount(lead.trained_days)} trained`, line: '' };
  }
}

/** The same in one line, for the card on Home. */
export function leadLine(lead, unit) {
  if (lead.kind === 'record') {
    const { value, what } = headlineText(lead.record, unit);
    return `${lead.record.exercise_name}: ${value}, ${what}`;
  }
  const { title, line } = leadWords(lead, unit);
  return line ? `${title}: ${line}` : title;
}

/** The week's records and reached goals without the one the page leads with. */
export function besidesLead({ lead, records, goals_reached }) {
  return {
    records: records.filter((r) => r.exercise_id !== lead.record?.exercise_id || r.kind !== lead.record.kind),
    goals: goals_reached.filter((goal) => goal.id !== lead.goal?.id),
  };
}

/** What a record gained over the best before it, as gainText wants it. A faster pace is a lower number. */
export function recordGain({ kind, value, previous_best, unit }) {
  if (previous_best == null) return { kind, unit, gain: null };
  return { kind, unit, gain: kind === 'pace' ? previous_best - value : value - previous_best };
}

/** [{ label, value, usual }]: only what there was; `usual` null when the server gives none. */
export function recapStats(recap, unit) {
  const volume = (lb) => formatVolume(lb, unit, { style: 'full', digits: 0, label: true });
  return [
    ['Sets', recap.sets, (n) => String(Math.round(n))],
    ['Volume', recap.volume, volume],
    ['Cardio', recap.cardio_seconds, (sec) => formatDuration(sec * 1000)],
  ]
    .filter(([, { value }]) => value > 0)
    .map(([label, { value, usual }, text]) => ({ label, value: text(value), usual: usual ? text(usual) : null }));
}

/** The week's days, Mon-Sun, as WeekDays takes them. A past week has no today. */
export function recapDays({ starts_on, ends_on, workout_days }, now = new Date()) {
  const today = toDateKey(now);
  const running = today >= starts_on && today <= ends_on;
  const { days } = weekActivity(workout_days.map((workout_day) => ({ workout_day })), running ? now : parseDay(ends_on));
  return running ? days : days.map((day) => ({ ...day, isToday: false }));
}

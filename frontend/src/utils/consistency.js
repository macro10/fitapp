// The consistency sentence of the Progress hero, from the weekly-frequency weeks
// (oldest first, the last one is the week in progress; `onBreak` marks a Break week, which is skipped).
import { weekCount } from './habitGoal';
import { weekMonday } from './isoWeek';

const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const AVERAGE_WEEKS = 8;

/**
 * "3 days a week for 7 weeks". The count named is the latest full week's day count, or the goal when that week
 * met it. The run is that week and the full weeks right before it with at least that many days; the current week
 * adds one once it has them too, and never breaks the run. At least 2 weeks.
 * Otherwise "Averaging 2 days a week" over the last 8 full weeks. Null with nothing to say.
 */
export function consistencySentence(weeks = []) {
  if (!weeks.length) return null;
  const current = weeks[weeks.length - 1];
  const full = weeks.slice(0, -1).filter((w) => !w.onBreak);
  if (!full.length) return null;

  const latest = full[full.length - 1];
  const count = latest.goal && latest.dayCount >= latest.goal ? latest.goal : latest.dayCount;
  if (count) {
    let run = 0;
    while (run < full.length && full[full.length - 1 - run].dayCount >= count) run += 1;
    if (!current.onBreak && current.dayCount >= count) run += 1;
    if (run >= 2) return `${days(count)} a week for ${weekCount(run)}`;
  }

  const recent = full.slice(-AVERAGE_WEEKS);
  const total = recent.reduce((sum, w) => sum + w.dayCount, 0);
  if (!total) return null;
  const average = Math.round(total / recent.length);
  return average ? `Averaging ${days(average)} a week` : 'Averaging under 1 day a week';
}

/**
 * The weeks with `onBreak` set on those inside the Break (`{ starts_on, ends_on }` of the habit-goal answer, or null).
 * Only the running or coming Break is known here: weeks of an earlier Break count as ordinary weeks.
 */
export function markBreak(weeks = [], brk) {
  if (!brk) return weeks;
  return weeks.map((w) => {
    const monday = weekMonday(w.week);
    return monday >= brk.starts_on && monday <= brk.ends_on ? { ...w, onBreak: true } : w;
  });
}

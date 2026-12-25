// The consistency sentence of the Progress hero, from the weekly-frequency weeks
// (oldest first, the last one is the week in progress; `onBreak` marks a Break week, which is skipped).
import { weekCount } from './habitGoal';
import { weekMonday } from './isoWeek';
import { formatShortDate } from './formatDate';

const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const AVERAGE_WEEKS = 8;

/** The run the sentence names: `{ count, length, members }` (`members`: its full weeks, oldest first), or null. */
function latestRun(weeks) {
  const current = weeks[weeks.length - 1];
  const full = weeks.slice(0, -1).filter((w) => !w.onBreak);
  if (!full.length) return null;
  const latest = full[full.length - 1];
  const count = latest.goal && latest.dayCount >= latest.goal ? latest.goal : latest.dayCount;
  if (!count) return null;
  let fullWeeks = 0;
  while (fullWeeks < full.length && full[full.length - 1 - fullWeeks].dayCount >= count) fullWeeks += 1;
  const length = fullWeeks + (!current.onBreak && current.dayCount >= count ? 1 : 0);
  return length >= 2 ? { count, length, members: full.slice(-fullWeeks) } : null;
}

/**
 * "3 days a week for 7 weeks". The count named is the latest full week's day count, or the goal when that week
 * met it. The run is that week and the full weeks right before it with at least that many days; the current week
 * adds one once it has them too, and never breaks the run. At least 2 weeks.
 * Otherwise "Averaging 2 days a week" over the last 8 full weeks. Null with nothing to say.
 */
export function consistencySentence(weeks = []) {
  if (!weeks.length) return null;
  const full = weeks.slice(0, -1).filter((w) => !w.onBreak);
  if (!full.length) return null;

  const run = latestRun(weeks);
  if (run) return `${days(run.count)} a week for ${weekCount(run.length)}`;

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

const BAR_WEEKS = 12;
const metGoal = (w) => w.dayCount >= w.goal;
// full weeks that had a goal and were not a Break: the ones a goal can judge
const judgedWeeks = (weeks) => weeks.slice(0, -1).filter((w) => !w.onBreak && w.goal);

/**
 * The Consistency sheet's one line under the verdict (weeks as for `consistencySentence`, Break weeks marked):
 * "Your goal is 3 days. You have met it every week since Nov 2." (a run of 2+ weeks, each judged by the goal it had).
 * A run the sentence names is always dated by the Monday it began: met as above when its days are the goal's and no
 * week of it missed the goal it had, else "... You have trained 3 days every week since Nov 2." (also without a goal).
 * No run: "... You met it in 4 of the last 9 weeks." (at most 12); without a goal the average of the last 8 full weeks.
 */
export function consistencyExplanation(weeks = [], goalDays = null) {
  const run = weeks.length ? latestRun(weeks) : null;
  const since = run && formatShortDate(weekMonday(run.members[0].week));
  const trained = run && `You have trained ${days(run.count)} every week since ${since}.`;
  if (!goalDays) {
    if (run) return `No weekly goal. ${trained}`;
    const recent = weeks.slice(0, -1).filter((w) => !w.onBreak).slice(-AVERAGE_WEEKS);
    if (!recent.length) return 'No weekly goal.';
    if (recent.length === 1) return `No weekly goal. You trained ${days(recent[0].dayCount)} last week.`;
    const average = recent.reduce((sum, w) => sum + w.dayCount, 0) / recent.length;
    return `No weekly goal. You averaged ${average.toFixed(1)} days a week over the last ${weekCount(recent.length)}.`;
  }
  const goalLine = `Your goal is ${days(goalDays)}.`;
  const judged = judgedWeeks(weeks);
  let streak = 0;
  while (streak < judged.length && metGoal(judged[judged.length - 1 - streak])) streak += 1;
  if (streak >= 2) return `${goalLine} You have met it every week since ${formatShortDate(weekMonday(judged[judged.length - streak].week))}.`;
  if (run) {
    const met = run.count === goalDays && run.members.every((w) => !w.goal || metGoal(w));
    return `${goalLine} ${met ? `You have met it every week since ${since}.` : trained}`;
  }
  if (!judged.length) return goalLine;
  if (judged.length === 1) return streak ? `${goalLine} You met it last week.` : goalLine;
  const recent = judged.slice(-BAR_WEEKS);
  return `${goalLine} You met it in ${recent.filter(metGoal).length} of the last ${weekCount(recent.length)}.`;
}

/**
 * The last 12 weeks as bars, oldest first: `met` judges a full week by the goal it had
 * (null: no goal then, a Break week, or the week in progress).
 */
export function weekBars(weeks = []) {
  const shown = weeks.slice(-BAR_WEEKS);
  return shown.map((w, i) => {
    const current = i === shown.length - 1;
    const onBreak = Boolean(w.onBreak);
    return {
      id: weekMonday(w.week), dayCount: w.dayCount, goal: w.goal ?? null,
      met: current || onBreak || !w.goal ? null : metGoal(w), onBreak, current,
    };
  });
}

/** The bars in words (the chart's accessible name). */
export function weekBarsLabel(bars, goalDays = null) {
  const judged = bars.filter((b) => b.met !== null);
  const running = bars.find((b) => b.current);
  return [
    `Days trained per week, last ${weekCount(bars.length)}.`,
    judged.length ? `Goal met in ${judged.filter((b) => b.met).length} of ${judged.length} full weeks.` : null,
    goalDays ? `The goal line is at ${days(goalDays)}.` : null,
    running && !running.onBreak ? `This week is still open: ${days(running.dayCount)} so far.` : null,
  ].filter(Boolean).join(' ');
}

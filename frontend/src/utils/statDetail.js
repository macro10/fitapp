// Adapters: one stat's data -> Stat Detail sheet props (ui/stat-detail-sheet.jsx). Pure, so each is unit tested.
// Volumes and goal points arrive in lb; charts get them converted to the Weight Unit.
import { formatShortDate, parseDay } from './formatDate';
import { convertWeight, formatVolume, formatWeight, formatWeightNumber } from './weight';
import { weekActivity, weekStart, ymd } from './workoutWeeks';
import { weekMonday } from './isoWeek';
import { consistencyExplanation, consistencySentence, markBreak, weekBars, weekBarsLabel } from './consistency';
import { weekCount } from './habitGoal';
import { goalChart, goalSubline, goalVerdict } from './strengthGoal';
import { shortLiftName } from './shortNames';
import { allTimeLine, formatBestSet, formatMonthYear, formatPrValue, percentTable, PR_LABEL } from './exerciseDetail';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// weekly-frequency weeks are ISO weeks ("2026-W51"): rows show and link to their Monday
const weekOf = (w) => `Week of ${formatShortDate(weekMonday(w.week))}`;
const recapTo = (w) => `/recap/${weekMonday(w.week)}`;
const TREND_WEEKS = 12;

const volumeTrend = (data, unit) => ({
  data, label: 'Volume', unit, zero: true, formatValue: (v) => formatVolume(v, unit, { from: unit, label: true }),
});

/** Home "This week": workouts since Monday, their rows, weekly volume, last week. */
export function homeWeekStat(workouts, now = new Date(), unit = 'lb') {
  const { count, volume } = weekActivity(workouts, now);
  const thisWeek = ymd(weekStart(now));
  const lastWeekStart = new Date(weekStart(now));
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);
  const lastWeek = ymd(lastWeekStart);

  const byWeek = new Map();
  const items = [];
  let lastCount = 0;
  for (const w of workouts || []) {
    if (!w?.workout_day || Number.isNaN(parseDay(w.workout_day).getTime())) continue;
    const key = ymd(weekStart(w.workout_day));
    const v = Number(w.total_volume) || 0;
    byWeek.set(key, (byWeek.get(key) || 0) + v);
    if (key === thisWeek) {
      items.push({ id: w.id, date: w.workout_day, detail: w.name, value: formatVolume(v, unit, { label: true }), to: `/workouts/${w.id}` });
    } else if (key === lastWeek) lastCount += 1;
  }
  const data = [];
  for (let i = TREND_WEEKS - 1; i >= 0; i -= 1) {
    const d = weekStart(now);
    d.setDate(d.getDate() - 7 * i);
    const key = ymd(d);
    data.push({ x: key, value: convertWeight(byWeek.get(key) || 0, 'lb', unit) });
  }
  const lastVolume = byWeek.get(lastWeek) || 0;
  return {
    title: 'This week',
    value: String(count),
    unit: count === 1 ? 'workout' : 'workouts',
    meaning: `Workouts logged since Monday, ${formatVolume(volume, unit, { label: true })} lifted in all.`,
    trend: volumeTrend(data, unit),
    items,
    itemsLabel: 'Workouts this week',
    comparison: `Last week: ${plural(lastCount, 'workout')}, ${formatVolume(lastVolume, unit, { label: true })}`,
  };
}

/**
 * Consistency (and the Streak): the Progress row's sentence as the verdict, one line of explanation, the last 12 weeks
 * as bars against the goal, the Streak facts, every week (newest first, behind "All weeks") and the goal's editor.
 * `weeks`: weekly-frequency weeks, the last one in progress; `goal`: the habit-goal answer.
 */
export function consistencyStat(weeks = [], goal = null, { onEdit } = {}) {
  const marked = markBreak(weeks, goal?.break);
  const goalDays = goal?.days_per_week || null;
  const streak = goal?.streak;
  const bars = weekBars(marked);
  const items = [...marked].reverse().map((w, i) => ({
    id: weekMonday(w.week), date: weekMonday(w.week), dateLabel: i === 0 ? 'This week' : weekOf(w), to: recapTo(w),
    // judged by the goal the week had; a week before any goal: its days only
    value: w.onBreak ? 'Break' : w.goal ? `${w.dayCount} of ${w.goal} days` : plural(w.dayCount, 'day'),
  }));
  return {
    title: 'Consistency',
    verdict: consistencySentence(marked) || 'Nothing to count yet',
    meaning: consistencyExplanation(marked, goalDays),
    bars: { weeks: bars, goal: goalDays, label: weekBarsLabel(bars, goalDays) },
    table: goalDays ? [
      { label: 'Streak', value: weekCount(streak?.current ?? 0) },
      streak?.longest > 0 && { label: 'Longest streak', value: weekCount(streak.longest) },
      streak?.forgiven > 0 && { label: 'Forgiven weeks', value: String(streak.forgiven) },
      streak?.recent?.of > 0 && { label: 'Goal met', value: `${streak.recent.met} of ${streak.recent.of} recent weeks` },
    ].filter(Boolean) : [],
    tableLabel: 'Streak',
    tableColumns: 1,
    items,
    itemsLabel: 'All weeks',
    itemsToggle: { label: 'All weeks', aside: String(items.length) },
    action: onEdit ? { label: 'Edit weekly goal', onClick: onEdit, variant: 'outline' } : undefined,
  };
}

/**
 * Strength goal sheet: "will I reach it?". Verdict = the row's outlook words, the best set against the target, the line
 * with the goal line and the projection, the lift's own page (sessions live there), "Edit goal".
 * `among`: the lifts shown together (short names). The lift link leaves the sheet open: Back from the lift returns to it.
 */
export function strengthGoalStat(goal, unit = 'lb', { among } = {}) {
  const name = shortLiftName(goal.exercise, { among });
  return {
    title: `${name} goal`,
    verdict: goalVerdict(goal),
    meaning: goalSubline(goal, unit),
    goalChart: goalChart(goal, unit),
    links: [{ id: 'lift', detail: `Open ${name}`, to: `/exercises/${goal.exercise.id}` }],
    action: { label: 'Edit goal', to: `/goals/${goal.id}` },
  };
}

/** PR events (records `prs`, newest first) as rows of a Stat Detail sheet: day, kind, value, link to the workout. */
export function prHistoryRows(prs, unit = 'lb') {
  return (prs || []).map((pr) => {
    const label = PR_LABEL[pr.kind] || pr.kind;
    const prev = pr.previous_best == null ? null : formatPrValue(pr, pr.previous_best, unit);
    return {
      id: `pr-${pr.workout_id}-${pr.kind}`,
      date: pr.workout_day,
      // the record's kind and what it beat: "Heaviest · prev 175 lb", read out as "Heaviest · previous best 175 lb"
      detail: prev == null ? label : `${label} · prev ${prev}`,
      detailLabel: prev == null ? undefined : `${label} · previous best ${prev}`,
      value: formatPrValue(pr, pr.value, unit),
      to: pr.workout_id != null ? `/workouts/${pr.workout_id}` : undefined,
    };
  });
}

/** Exercise page "PR history" where there is no Est. 1RM headline to hold it (cardio, no eligible set). */
export function prHistoryStat(prs, unit = 'lb') {
  const count = (prs || []).length;
  return {
    name: 'prs',
    title: 'PR history',
    value: String(count),
    unit: count === 1 ? 'record' : 'records',
    meaning: 'Each time a workout beat every one before it.',
    items: prHistoryRows(prs, unit),
    itemsLabel: 'PR history',
    linkRows: true,
  };
}

/** A Heaviest Lift's milestone (Best lifts answer) as one line: "Heaviest lift: 1.5× body weight" | "… 2 plates a side". */
export function milestoneLine(milestone, { spoken = false } = {}) {
  if (!milestone) return undefined;
  const { kind, value } = milestone;
  const words = kind === 'body_weight' ? `${value}${spoken ? ' times' : '×'} body weight` : `${value} ${value === 1 ? 'plate' : 'plates'} a side`;
  return `Heaviest lift: ${words}`;
}

// The table shows every other percent (100, 90 ... 50) until "Show every 5%"
const everyTenth = (percent) => percent % 10 === 0;

/**
 * Exercise page "Est. 1RM" (records `current_e1rm`, `best_e1rm`): the number with the all-time one beside it when
 * they differ, the 100-50% table based on it (values in `unit`, named once by the list), rows to the workouts of
 * the current and the all-time set and to the PR history sheet (`prs` newest first, `onPrHistory` opens it), the
 * milestone line. The explanation waits behind the info button.
 */
export function currentE1rmStat(current, best, exercise = null, unit = 'lb', prs = [], milestone = null, onPrHistory = undefined) {
  if (!current) return null;
  const latest = current.basis === 'latest';
  const differs = Boolean(allTimeLine(best, current, unit));
  const links = [{
    id: 'current', label: latest ? 'Last trained' : 'Best set', detail: formatBestSet(current.set, exercise, unit),
    aside: formatShortDate(current.workout_day), to: current.workout_id != null ? `/workouts/${current.workout_id}` : undefined,
  }];
  if (differs) {
    links.push({
      id: 'all-time', label: 'All-time', detail: formatBestSet(best.set, exercise, unit),
      aside: formatMonthYear(best.workout_day), to: best.workout_id != null ? `/workouts/${best.workout_id}` : undefined,
    });
  }
  const count = (prs || []).length;
  if (count > 0 && onPrHistory) links.push({ id: 'prs', detail: 'PR history', aside: String(count), onOpen: onPrHistory });
  return {
    name: 'e1rm',
    title: 'Est. 1RM',
    value: formatWeight(current.value, unit, current.unit || 'lb'),
    aside: differs ? `All-time ${formatWeight(best.value, unit, best.unit || 'lb')}` : undefined,
    info: true,
    meaning: latest
      ? 'The heaviest single rep your latest session implies, from its best set\'s weight and reps (Epley formula). Nothing logged in the last 90 days.'
      : 'The heaviest single rep your best set of the last 90 days implies, from its weight and reps (Epley formula).',
    table: percentTable(current.value, unit).map((r) => ({
      label: `${r.percent}%`, value: formatWeightNumber(r.weight, unit), ...(everyTenth(r.percent) ? {} : { extra: true }),
    })),
    tableLabel: `Percentages of Est. 1RM, in ${unit}`,
    tableColumns: 1,
    tableMore: { label: 'Show every 5%', less: 'Show less' },
    links,
    comparison: milestoneLine(milestone),
    // "1.5×" is read out as "1.5 times"
    comparisonSpoken: milestone?.kind === 'body_weight' ? milestoneLine(milestone, { spoken: true }) : undefined,
  };
}

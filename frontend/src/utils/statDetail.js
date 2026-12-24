// Adapters: one stat's data -> Stat Detail sheet props (ui/stat-detail-sheet.jsx). Pure, so each is unit tested.
// Volumes and goal points arrive in lb; charts get them converted to the Weight Unit.
import { formatShortDate, parseDay } from './formatDate';
import { convertWeight, formatVolume, formatWeight } from './weight';
import { weekActivity, weekStart, ymd } from './workoutWeeks';
import { weekMonday } from './isoWeek';
import { formatBest, formatGoalTarget } from './strengthGoal';
import { formatSetsByWeight } from './sessionHistory';
import { allTimeLine, formatBestSet, formatPrValue, percentTable, PR_LABEL } from './exerciseDetail';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const average = (weeks) => weeks.reduce((sum, w) => sum + w.dayCount, 0) / weeks.length;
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

/** Weekly goal: the Streak, recent full weeks against their goal, the longest Streak. */
export function weeklyGoalStat(goal, weeks = []) {
  const current = goal?.streak?.current ?? 0;
  const longest = goal?.streak?.longest;
  const target = goal?.days_per_week;
  const full = weeks.slice(0, -1).reverse(); // the last week is still in progress
  return {
    title: 'Streak',
    value: String(current),
    unit: 'weeks in a row',
    meaning: `Weeks in a row you hit ${plural(target, 'day')} since setting this goal. ${
      goal?.week?.status === 'break' ? "You're on a Break: your streak is safe." : "A Break doesn't end it."}`,
    items: full.map((w) => ({
      id: weekMonday(w.week), date: weekMonday(w.week), dateLabel: weekOf(w), to: recapTo(w),
      // a week before the Habit Goal had none: its days only
      value: w.goal ? `${w.dayCount} of ${w.goal} days` : plural(w.dayCount, 'day'),
    })),
    itemsLabel: 'Recent weeks',
    comparison: longest ? `Longest streak: ${plural(longest, 'week')}` : undefined,
  };
}

/** Consistency: average days a week over full weeks, days per week, last 4 weeks vs the 4 before. */
export function consistencyStat(weeks = []) {
  const full = weeks.slice(0, -1); // the last week is still in progress
  const recent = full.slice(-4);
  const before = full.slice(-8, -4);
  return {
    title: 'Average',
    value: full.length ? average(full).toFixed(1) : '0.0',
    unit: 'days a week',
    meaning: 'Days you trained, averaged over full weeks, empty weeks included.',
    trend: { data: full.map((w) => ({ x: weekMonday(w.week), value: w.dayCount })), label: 'Days trained', unit: 'days', zero: true, formatValue: (v) => plural(v, 'day') },
    items: [...full].reverse().map((w) => ({ id: weekMonday(w.week), date: weekMonday(w.week), dateLabel: weekOf(w), value: plural(w.dayCount, 'day'), to: recapTo(w) })),
    itemsLabel: 'Weeks',
    comparison: before.length === 4
      ? `Last 4 weeks: ${average(recent).toFixed(1)} a week. The 4 before: ${average(before).toFixed(1)}`
      : undefined,
  };
}

/** Strength goal: best set of the target, the 12-week line, sessions (fetched on open), "Edit goal". */
export function strengthGoalStat(goal, history, unit = 'lb') {
  const best = formatBest(goal.best, goal.exercise, unit);
  return {
    title: goal.exercise.name,
    value: best || 'No best yet',
    unit: `of ${formatGoalTarget(goal, unit)}`,
    meaning: 'Your best set since the goal was set, against the target.',
    trend: {
      data: (goal.points || []).filter((p) => p.value != null).map((p) => ({ x: p.workout_day, value: convertWeight(p.value, 'lb', unit) })),
      label: 'Est. 1RM', unit, formatValue: (v) => formatWeight(v, unit),
    },
    // history endpoint rows: { id, workout_id, workout_day, sets, reps_per_set, weights_per_set, weight_unit, ... }
    items: history?.map((s) => ({
      id: s.id, date: s.workout_day, detail: formatSetsByWeight(s, unit, goal.exercise), to: `/workouts/${s.workout_id}`,
    })),
    itemsLabel: 'Sessions',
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

/**
 * Exercise page "Current Est. 1RM" (records `current_e1rm`, `best_e1rm`): the number, what it is, the full
 * 100-50% table based on it, rows to the workouts of the current and the all-time set, and the PR history
 * (`prs`: newest first).
 */
/** A Heaviest Lift's milestone (Best lifts answer) as one line: "Heaviest lift: 1.5× body weight" | "… 2 plates a side". */
export function milestoneLine(milestone, { spoken = false } = {}) {
  if (!milestone) return undefined;
  const { kind, value } = milestone;
  const words = kind === 'body_weight' ? `${value}${spoken ? ' times' : '×'} body weight` : `${value} ${value === 1 ? 'plate' : 'plates'} a side`;
  return `Heaviest lift: ${words}`;
}

export function currentE1rmStat(current, best, exercise = null, unit = 'lb', prs = [], milestone = null) {
  if (!current) return null;
  const latest = current.basis === 'latest';
  const row = (r, label) => ({
    id: `${label}-${r.workout_id}`,
    date: r.workout_day,
    detail: `${label} · ${formatBestSet(r.set, exercise, unit)}`,
    value: formatWeight(r.value, unit, r.unit || 'lb'),
    to: r.workout_id != null ? `/workouts/${r.workout_id}` : undefined,
  });
  const differs = Boolean(allTimeLine(best, current, unit));
  const items = [row(current, differs || !best ? (latest ? 'Last trained' : 'Current') : 'Current and all-time')];
  if (differs) items.push(row(best, 'All-time'));
  return {
    name: 'e1rm',
    title: 'Current Est. 1RM',
    value: formatWeight(current.value, unit, current.unit || 'lb'),
    meaning: latest
      ? 'The heaviest single rep your latest session implies, from its best set\'s weight and reps (Epley formula). Nothing logged in the last 90 days.'
      : 'The heaviest single rep your best set of the last 90 days implies, from its weight and reps (Epley formula).',
    table: percentTable(current.value, unit).map((r) => ({ label: `${r.percent}%`, value: formatWeight(r.weight, unit) })),
    tableLabel: 'Percentages of Current Est. 1RM',
    items,
    itemsLabel: 'Sets behind it',
    more: prHistoryRows(prs, unit),
    moreLabel: 'PR history',
    linkRows: true,
    comparison: milestoneLine(milestone),
    // "1.5×" is read out as "1.5 times"
    comparisonSpoken: milestone?.kind === 'body_weight' ? milestoneLine(milestone, { spoken: true }) : undefined,
  };
}

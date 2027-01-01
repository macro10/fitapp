import { homeWeekStat, consistencyStat, strengthGoalStat } from '../statDetail';
import { formatWeight } from '../weight';
import { formatBest, formatGoalTarget } from '../strengthGoal';
import { formatShortDate } from '../formatDate';

const now = new Date(2026, 11, 23, 12); // Wed Dec 23

// dates and months are worded against today's year
beforeEach(() => jest.useFakeTimers().setSystemTime(now));
afterEach(() => jest.useRealTimers());

describe('homeWeekStat', () => {
  const workouts = [
    { id: 2, workout_day: '2026-12-22', name: 'Legs Workout', total_volume: 3000 },
    { id: 1, workout_day: '2026-12-21', name: 'Chest Workout', total_volume: 5000 },
    { id: 3, workout_day: '2026-12-15', name: 'Back Workout', total_volume: 4000 },
  ];

  test('this week: count, workouts as rows, volume by week, last week', () => {
    const stat = homeWeekStat(workouts, now, 'lb');
    expect(stat.title).toBe('This week');
    expect([stat.value, stat.unit]).toEqual(['2', 'workouts']);
    expect(stat.meaning).toBeTruthy();
    expect(stat.items.map((r) => [r.id, r.to, r.detail])).toEqual([[2, '/workouts/2', 'Legs Workout'], [1, '/workouts/1', 'Chest Workout']]);
    expect(stat.trend.data.slice(-2)).toEqual([{ x: '2026-12-14', value: 4000 }, { x: '2026-12-21', value: 8000 }]);
    expect(stat.comparison).toBe('Last week: 1 workout, 4.0k lb');
  });

  test('nothing this week: no rows', () => {
    const stat = homeWeekStat(workouts.slice(2), now, 'lb');
    expect([stat.value, stat.unit]).toEqual(['0', 'workouts']);
    expect(stat.items).toEqual([]);
  });
});

const week = (w, dayCount, goal = 3) => ({ week: w, dayCount, workoutCount: dayCount, goal });

describe('consistencyStat', () => {
  const days = [1, 1, 1, 1, 3, 3, 3, 3, 2];
  const weeks = days.map((d, i) => week(`2026-W${43 + i}`, d)).concat(week('2026-W52', 1));
  const goal = { days_per_week: 3, week: { done: 1 }, break: null, streak: { current: 1, longest: 6, forgiven: 2, recent: { met: 4, of: 6 } } };

  test('verdict = the Progress row sentence, one line of explanation, bars of the last 12 weeks', () => {
    const stat = consistencyStat(weeks, goal);
    expect(stat.title).toBe('Consistency');
    expect(stat.verdict).toBe('2 days a week for 5 weeks');
    expect(stat.meaning).toMatch(/^Your goal is 3 days\. You have trained 2 days every week since Nov 16(, 2026)?\.$/); // the run of the verdict, dated
    expect(stat.value).toBeUndefined();
    expect(stat.bars.weeks).toHaveLength(10);
    expect(stat.bars.weeks[4]).toMatchObject({ id: '2026-11-16', dayCount: 3, goal: 3, met: true, current: false });
    expect(stat.bars.weeks[9]).toMatchObject({ id: '2026-12-21', current: true });
    expect(stat.bars.goal).toBe(3);
    expect(stat.bars.label).toBe('Days trained per week, last 10 weeks. Goal met in 4 of 9 full weeks. The goal line is at 3 days. This week is still open: 1 day so far.');
  });

  test('rows: Streak, longest, forgiven weeks, recent weeks; nothing empty', () => {
    expect(consistencyStat(weeks, goal).table).toEqual([
      { label: 'Streak', value: '1 week' },
      { label: 'Longest streak', value: '6 weeks' },
      { label: 'Forgiven weeks', value: '2' },
      { label: 'Goal met', value: '4 of 6 recent weeks' },
    ]);
    const bare = { ...goal, streak: { current: 0, longest: 0, forgiven: 0, recent: null } };
    expect(consistencyStat(weeks, bare).table).toEqual([{ label: 'Streak', value: '0 weeks' }]);
    expect(consistencyStat(weeks, { ...goal, streak: null }).table).toEqual([{ label: 'Streak', value: '0 weeks' }]);
  });

  test('All weeks: every week newest first behind a toggle, each to its recap, judged by the goal it had', () => {
    const mixed = [week('2026-W49', 2, null), week('2026-W50', 3), { ...week('2026-W51', 0), onBreak: true }, week('2026-W52', 1)];
    const stat = consistencyStat(mixed, goal);
    expect(stat.itemsToggle).toEqual({ label: 'All weeks', aside: '4' });
    expect(stat.items.map((r) => [r.id, r.to, r.dateLabel, r.value])).toEqual([
      ['2026-12-21', '/recap/2026-12-21', 'This week', '1 of 3 days'],
      ['2026-12-14', '/recap/2026-12-14', expect.stringMatching(/^Week of Dec 14/), 'Break'],
      ['2026-12-07', '/recap/2026-12-07', expect.stringMatching(/^Week of Dec 7/), '3 of 3 days'],
      ['2026-11-30', '/recap/2026-11-30', expect.stringMatching(/^Week of Nov 30/), '2 days'],
    ]);
    expect(stat.bars.weeks[2]).toMatchObject({ onBreak: true, met: null });
  });

  test('the action edits the weekly goal', () => {
    const onEdit = jest.fn();
    expect(consistencyStat(weeks, goal, { onEdit }).action).toEqual({ label: 'Edit weekly goal', onClick: onEdit, variant: 'outline' });
    expect(consistencyStat(weeks, goal).action).toBeUndefined();
  });
});

describe('strengthGoalStat', () => {
  const exercise = { id: 3, name: 'Bench Press', muscle_group: 'chest', category: 'strength', body_weight_share: null };
  const goal = {
    id: 7, exercise, weight: 200, weight_unit: 'lb', reps: 5, trend: 'rising', projected_month: '2027-02', deadline: null,
    deadline_outlook: null, target_e1rm: 233.3,
    best: { set: { weight: 185, reps: 5, weight_unit: 'lb' } },
    points: [{ workout_day: '2026-12-01', value: 200 }, { workout_day: '2026-12-08', value: 210 }],
  };

  test('verdict = the outlook words, best against the target, the lift link, Edit goal; no session list', () => {
    const stat = strengthGoalStat(goal, 'lb');
    expect(stat.title).toBe('Bench Press goal');
    expect(stat.verdict).toBe('Rising · around February');
    expect(stat.meaning).toBe('Now 185 lb × 5. The goal is 200 lb × 5.');
    expect(stat.meaning).toBe(`Now ${formatBest(goal.best, exercise, 'lb')}. The goal is ${formatGoalTarget(goal, 'lb')}.`);
    expect(stat.links).toEqual([{ id: 'lift', detail: 'Open Bench Press', to: '/exercises/3' }]);
    expect(stat.action).toEqual({ label: 'Edit goal', to: '/goals/7' });
    expect(stat.items).toBeUndefined();
    expect(stat.trend).toBeUndefined();
  });

  test('verdict with a deadline, and without any words', () => {
    expect(strengthGoalStat({ ...goal, deadline: '2027-02-01', deadline_outlook: 'ahead' }, 'lb').verdict).toBe('On track for February');
    expect(strengthGoalStat({ ...goal, trend: 'stalled', projected_month: null }, 'lb').verdict).toBe('Steady');
    expect(strengthGoalStat({ ...goal, trend: 'unknown', projected_month: null }, 'lb').verdict).toBe('No trend yet');
  });

  test('short lift name, full when another goal would show the same', () => {
    const barbell = { ...exercise, name: 'Barbell Bench Press' };
    const stat = strengthGoalStat({ ...goal, exercise: barbell }, 'lb', { among: [barbell, { ...exercise, id: 4, name: 'Dumbbell Bench Press' }] });
    expect(stat.links[0].detail).toBe('Open Barbell Bench Press');
    expect(strengthGoalStat({ ...goal, exercise: barbell }, 'lb').links[0].detail).toBe('Open Bench Press');
  });

  test('chart: points by Workout Day, the goal line named, a projection to the projected month', () => {
    const chart = strengthGoalStat(goal, 'lb').goalChart;
    expect(chart.points).toEqual([{ x: '2026-12-01', value: 200 }, { x: '2026-12-08', value: 210 }]);
    expect(chart.goal).toEqual({ value: 233.3, label: 'goal 200 × 5' });
    expect(chart.projection).toEqual({ x: '2027-02-28', label: 'Feb' });
    expect(chart.nowLabel).toBe('185 × 5');
    expect(chart.label).toBe(`Est. 1RM from ${formatWeight(200, 'lb')} on ${formatShortDate('2026-12-01')} to ${formatWeight(210, 'lb')} on ${formatShortDate('2026-12-08')}. `
      + `The goal line is at ${formatWeight(233.3, 'lb')} (200 lb × 5). At this pace it meets the goal line in February.`);
  });

  test('no projection without a projected month, for a month already behind the line, or at the goal', () => {
    const none = strengthGoalStat({ ...goal, projected_month: null }, 'lb').goalChart;
    expect(none.projection).toBeNull();
    expect(none.label).not.toMatch(/pace/);
    expect(strengthGoalStat({ ...goal, projected_month: '2026-11' }, 'lb').goalChart.projection).toBeNull();
    expect(strengthGoalStat({ ...goal, target_e1rm: 205 }, 'lb').goalChart.projection).toBeNull();
  });

  test('kg: line and goal line converted from lb', () => {
    const chart = strengthGoalStat(goal, 'kg').goalChart;
    expect(chart.points[0].value).toBeCloseTo(90.7, 1);
    expect(chart.goal.value).toBeCloseTo(105.8, 1);
  });

  test('no best yet: said so, and no chart without points', () => {
    const stat = strengthGoalStat({ ...goal, best: null, points: [] }, 'lb');
    expect(stat.meaning).toBe('No best yet. The goal is 200 lb × 5.');
    expect(stat.goalChart).toBeNull();
  });

  test('bodyweight goal: best with body weight, target as added weight', () => {
    const pullUp = { ...exercise, name: 'Pull-Up', body_weight_share: 100 };
    const best = { set: { weight: 25, reps: 5, weight_unit: 'lb', body_weight_used: 180, body_weight_used_unit: 'lb' } };
    const stat = strengthGoalStat({ ...goal, exercise: pullUp, weight: 45, best }, 'lb');
    expect(stat.meaning).toBe('Now BW + 25 lb × 5. The goal is +45 lb × 5.');
    expect(strengthGoalStat({ ...goal, exercise: pullUp, weight: 0, reps: 10, best: null }, 'lb').meaning).toBe('No best yet. The goal is BW × 10.');
  });
});

// weekly-frequency endpoint rows: { week: ISO week, workoutCount, dayCount, goal: target that week | null }
describe('weeks from the weekly-frequency endpoint', () => {
  const api = [
    { week: '2026-W50', workoutCount: 3, dayCount: 3, goal: null },
    { week: '2026-W51', workoutCount: 4, dayCount: 3, goal: 3 },
    { week: '2026-W52', workoutCount: 1, dayCount: 1, goal: 3 },
  ];
  test('week rows: this week first, then "Week of" their Monday', () => {
    const stat = consistencyStat(api);
    expect(stat.items.map((i) => [i.dateLabel, i.to])).toEqual([
      ['This week', '/recap/2026-12-21'], ['Week of Dec 14', '/recap/2026-12-14'], ['Week of Dec 7', '/recap/2026-12-07'],
    ]);
  });
  test('bars are keyed by their Monday, oldest first', () => {
    expect(consistencyStat(api).bars.weeks.map((b) => b.id)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
  });
  test('home volumes carry the Weight Unit', () => {
    const stat = homeWeekStat([{ id: 1, workout_day: '2026-12-21', name: 'Legs Workout', total_volume: 4400 }], new Date(2026, 11, 22), 'lb');
    expect(stat.meaning).toBe('Workouts logged since Monday, 4.4k lb lifted in all.');
    expect(stat.comparison).toBe('Last week: 0 workouts, 0 lb');
    expect(stat.items[0].value).toBe('4.4k lb');
  });
});

describe('currentE1rmStat (exercise-page 01)', () => {
  const { currentE1rmStat } = require('../statDetail');
  const best = { value: 180, unit: 'lb', set: { weight: 150, reps: 6, weight_unit: 'lb' }, workout_id: 5, workout_day: '2025-12-26' };
  const current = { value: 177, unit: 'lb', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 50, workout_day: '2026-12-15', basis: 'recent' };

  test('value and meaning', () => {
    const stat = currentE1rmStat(current, best, null, 'lb');
    expect(stat.value).toBe('177 lb');
    expect(stat.meaning).toMatch(/last 90 days/);
    expect(stat.meaning).toMatch(/Epley/);
  });
  test('nothing in the last 90 days: says so', () => {
    const stat = currentE1rmStat({ ...current, basis: 'latest' }, best, null, 'lb');
    expect(stat.meaning).toMatch(/latest session/);
    expect(stat.links[0].label).toBe('Last trained');
  });
  test('no current number: null', () => {
    expect(currentE1rmStat(null, best)).toBeNull();
  });
});

// card-text 04: PR history lives in the Stat Detail sheet, each row with what it beat
describe('PR history (exercise page)', () => {
  const { prHistoryRows, prHistoryStat } = require('../statDetail');
  const prs = [
    { workout_id: 30, workout_day: '2026-11-28', kind: 'e1rm', value: 247, previous_best: 240, unit: 'lb' },
    { workout_id: 20, workout_day: '2026-11-20', kind: 'heaviest', value: 185, previous_best: 175, unit: 'lb' },
    { workout_id: 10, workout_day: '2026-11-10', kind: 'heaviest', value: 175, previous_best: null, unit: 'lb' },
  ];

  test('prHistoryRows: day, kind with the previous best, value, link to the workout', () => {
    const rows = prHistoryRows(prs, 'lb');
    expect(rows.map((r) => [r.date, r.detail, r.value, r.to])).toEqual([
      ['2026-11-28', 'Est. 1RM · prev 240 lb', '247 lb', '/workouts/30'],
      ['2026-11-20', 'Heaviest · prev 175 lb', '185 lb', '/workouts/20'],
      ['2026-11-10', 'Heaviest', '175 lb', '/workouts/10'],
    ]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(3);
    expect(prHistoryRows(prs, 'kg')[1]).toMatchObject({ detail: 'Heaviest · prev 79.4 kg', value: '83.9 kg' });
    // screen readers hear the words in full
    expect(prHistoryRows(prs, 'lb')[1].detailLabel).toBe('Heaviest · previous best 175 lb');
    expect(prHistoryRows(null)).toEqual([]);
  });

  test('prHistoryStat: the count as value, the rows as Link Rows', () => {
    expect(prHistoryStat(prs, 'lb')).toMatchObject({ title: 'PR history', value: '3', unit: 'records', itemsLabel: 'PR history', linkRows: true, items: prHistoryRows(prs, 'lb') });
    expect(prHistoryStat(prs.slice(0, 1), 'lb')).toMatchObject({ value: '1', unit: 'record' });
  });
});

describe('milestone in the Est. 1RM sheet (card-text 05)', () => {
  const { currentE1rmStat, milestoneLine } = require('../statDetail');
  const current = { value: 239.2, unit: 'lb', workout_id: 1, workout_day: '2026-12-01', basis: 'recent', set: { weight: 205, reps: 5, weight_unit: 'lb' } };

  test('one line per kind, none without a milestone', () => {
    expect(milestoneLine({ kind: 'body_weight', value: 1.5 })).toBe('Heaviest lift: 1.5× body weight');
    expect(milestoneLine({ kind: 'plates', value: 1 })).toBe('Heaviest lift: 1 plate a side');
    expect(milestoneLine({ kind: 'plates', value: 2 })).toBe('Heaviest lift: 2 plates a side');
    expect(milestoneLine(null)).toBeUndefined();
    expect(milestoneLine({ kind: 'body_weight', value: 1.5 }, { spoken: true })).toBe('Heaviest lift: 1.5 times body weight');
  });

  test('the sheet carries it as its closing line', () => {
    expect(currentE1rmStat(current, current, null, 'lb', [], { kind: 'body_weight', value: 1 }).comparison).toBe('Heaviest lift: 1× body weight');
    expect(currentE1rmStat(current, current, null, 'lb').comparison).toBeUndefined();
  });
});

// calmer-screens 04: number + all-time, six percentages (every 5% one tap away), three rows, explanation behind info
describe('Est. 1RM sheet (calmer-screens 04)', () => {
  const { currentE1rmStat } = require('../statDetail');
  const best = { value: 180, unit: 'lb', set: { weight: 150, reps: 6, weight_unit: 'lb' }, workout_id: 5, workout_day: '2025-12-26' };
  const current = { value: 177.3, unit: 'lb', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 50, workout_day: '2026-12-19', basis: 'recent' };
  const prs = [
    { workout_id: 30, workout_day: '2026-11-28', kind: 'e1rm', value: 247, previous_best: 240, unit: 'lb' },
    { workout_id: 20, workout_day: '2026-11-20', kind: 'heaviest', value: 185, previous_best: 175, unit: 'lb' },
  ];

  test('header: "Est. 1RM", the current value, the all-time value beside it', () => {
    const stat = currentE1rmStat(current, best, null, 'lb');
    expect(stat).toMatchObject({ title: 'Est. 1RM', value: '177.3 lb', aside: 'All-time 180 lb' });
    expect(currentE1rmStat(current, best, null, 'kg').aside).toBe('All-time 81.6 kg');
  });
  test('all-time equal to the current value: not said twice', () => {
    expect(currentE1rmStat({ ...best, basis: 'recent' }, best, null, 'lb').aside).toBeUndefined();
  });
  test('table: values without a unit (the list name carries it), every other row one tap away', () => {
    const stat = currentE1rmStat(current, best, null, 'lb');
    expect(stat.table.filter((r) => !r.extra)).toEqual([
      { label: '100%', value: '177.3' }, { label: '90%', value: '159.5' }, { label: '80%', value: '142' },
      { label: '70%', value: '124' }, { label: '60%', value: '106.5' }, { label: '50%', value: '88.5' },
    ]);
    expect(stat.table.map((r) => r.label)).toEqual(['100%', '95%', '90%', '85%', '80%', '75%', '70%', '65%', '60%', '55%', '50%']);
    expect(stat.table[1]).toEqual({ label: '95%', value: '168.5', extra: true });
    expect(stat.tableMore).toEqual({ label: 'Show every 5%', less: 'Show less' });
    expect(stat.tableColumns).toBe(1);
    expect(stat.tableLabel).toBe('Percentages of Est. 1RM, in lb');
    expect(currentE1rmStat(current, best, null, 'kg').tableLabel).toBe('Percentages of Est. 1RM, in kg');
  });
  test('rows: Best set and All-time open their workouts, PR history (count) opens its sheet', () => {
    const onPrHistory = jest.fn();
    const stat = currentE1rmStat(current, best, null, 'lb', prs, null, onPrHistory);
    expect(stat.links).toEqual([
      { id: 'current', label: 'Best set', detail: '8 × 140 lb', aside: 'Dec 19', to: '/workouts/50' },
      { id: 'all-time', label: 'All-time', detail: '6 × 150 lb', aside: 'Dec 2025', to: '/workouts/5' },
      { id: 'prs', detail: 'PR history', aside: '2', onOpen: onPrHistory },
    ]);
    // the PR list is no longer in this sheet
    expect(stat.more).toBeUndefined();
    expect(stat.items).toBeUndefined();
  });
  test('current is the all-time best: one set row; no PRs: no PR history row', () => {
    const stat = currentE1rmStat({ ...best, basis: 'recent' }, best, null, 'lb', [], null, jest.fn());
    expect(stat.links.map((l) => [l.label, l.detail, l.to])).toEqual([['Best set', '6 × 150 lb', '/workouts/5']]);
  });
  test('nothing in the last 90 days: the row says "Last trained", the explanation says why', () => {
    const stat = currentE1rmStat({ ...current, basis: 'latest' }, best, null, 'lb');
    expect(stat.links[0]).toMatchObject({ label: 'Last trained', detail: '8 × 140 lb' });
    expect(stat.meaning).toMatch(/Nothing logged in the last 90 days/);
  });
  test('the explanation is behind the info button', () => {
    expect(currentE1rmStat(current, best, null, 'lb')).toMatchObject({ info: true, meaning: expect.stringMatching(/Epley/) });
  });
});

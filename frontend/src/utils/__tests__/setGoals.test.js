import {
  areAllGoalsMet, areaFill, areaRowLabel, areaSummary, areaTitle, goalsMetText, lastTrainedText, setGoalText, withLevel,
} from '../setGoals';

const GOALS = { focus: 14, normal: 10, maintain: 6, off: null };
const g = (muscle_group, recent_sets, days_since, level = 'normal') =>
  ({ muscle_group, recent_sets, days_since, level, goal: GOALS[level], suggested: true });

test.each([
  [g('legs', 0, 8), 'legs', 'Legs next'],
  [g('core', 5, 5), 'legs', 'Core, 5 sets to go'],
  [g('core', 9, 5), 'legs', 'Core, 1 set to go'],
  [g('core', 6.5, 5), 'legs', 'Core, 3.5 sets to go'],
  [g('chest', 12, 2), 'legs', 'Chest goal met'],
  [g('core', 3, 2, 'off'), 'legs', 'Core is off'],
])('title %#', (group, next, title) => expect(areaTitle(group, next)).toBe(title));

test('days, summary, row label and goal in words', () => {
  expect([null, 0, 1, 2].map((days_since) => lastTrainedText({ days_since }))).toEqual(['Not yet', 'Today', 'Yesterday', '2 days ago']);
  expect(areaSummary(g('legs', 0, 8))).toBe('0 of 10 sets, last done 8 days ago');
  expect(areaSummary(g('legs', 0, null))).toBe('0 of 10 sets, not done yet');
  expect(areaSummary(g('legs', 1, 1, 'off'))).toBe('1 set, last done yesterday');
  expect(areaSummary(g('core', 3, null))).toBe('3 of 10 sets'); // only as a helper muscle
  expect(areaRowLabel(g('legs', 0, 8))).toBe('Legs, 0 of 10 sets, 8 days ago');
  expect(areaRowLabel(g('core', 3, 1, 'off'))).toBe('Core, 3 sets, goal off, Yesterday');
  expect(setGoalText({ level: 'normal' })).toBe('Normal, 10 a week');
  expect(setGoalText({ level: 'off' })).toBe('Off');
});

test('goals met leaves out the groups that are off', () => {
  const groups = [g('chest', 12, 2), g('back', 4, 3), g('core', 0, null, 'off')];
  expect(goalsMetText(groups)).toBe('1 of 2 goals met');
  expect(areAllGoalsMet(groups)).toBe(false);
  expect(areAllGoalsMet([groups[0], groups[2]])).toBe(true);
  expect(goalsMetText([groups[2]])).toBe('');
  expect(areAllGoalsMet([groups[2]])).toBe(false);
});

describe('the body fills up with the share of the goal', () => {
  const green = (group) => {
    const color = /^color-mix\(in srgb, hsl\(var\(--primary\)\) (\d+)%, hsl\(var\(--muted-foreground\) \/ 0\.25\)\)$/.exec(areaFill(group));
    return color && Number(color[1]);
  };

  test.each(['focus', 'normal', 'maintain'])('%s: a valid color for every number of sets, greener with each', (level) => {
    const goal = GOALS[level];
    const greens = Array.from({ length: goal * 2 + 1 }, (_, i) => green(g('legs', i / 2, 3, level)));
    expect(greens).not.toContain(null);
    expect(greens[0]).toBe(0);
    expect(greens.every((value, i) => i === 0 || value > greens[i - 1])).toBe(true);
    expect(greens[goal * 2 - 1]).toBeLessThanOrEqual(60);
    expect(greens[goal * 2]).toBe(100);
  });

  test('over the goal is full green, off is gray', () => {
    expect(green(g('legs', 15, 3))).toBe(100);
    expect(green(g('legs', 5, 3, 'off'))).toBe(0);
  });
});

describe('another level', () => {
  const balance = { groups: [g('chest', 8, 3), g('back', 8, 5), g('shoulders', 0, 1), g('arms', 8, 3), g('legs', 4, 4), g('core', 9, null)] };

  test('orders as the server: goal first, not just trained, most short, longest ago, fixed order', () => {
    const next = withLevel(balance, 'legs', 'off');
    expect(next.order).toEqual(['back', 'chest', 'arms', 'core', 'shoulders', 'legs']);
    expect(next.next_area).toBe('back');
    expect(next.groups[4]).toMatchObject({ level: 'off', goal: null, suggested: false });
  });

  test('no Next Area when only just trained groups are short', () => {
    const next = withLevel({ groups: [g('chest', 12, 3), g('back', 2, 0)] }, 'chest', 'normal');
    expect(next.next_area).toBeNull();
  });
});

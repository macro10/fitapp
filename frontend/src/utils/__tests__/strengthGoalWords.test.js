// A Strength Goal's words on the Progress card: short name + target, then best left, trend and date right.
import { formatDeadlineShort, goalCardWords } from '../strengthGoal';

const TODAY = '2026-12-16';
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 9)));
afterEach(() => jest.useRealTimers());

describe('formatDeadlineShort', () => {
  test('within the coming twelve months: no year, also across New Year', () => {
    expect(formatDeadlineShort('2026-12-20', TODAY)).toBe('Dec 20');
    expect(formatDeadlineShort('2027-03-01', TODAY)).toBe('Mar 1');
    expect(formatDeadlineShort('2027-12-15', TODAY)).toBe('Dec 15');
    expect(formatDeadlineShort(TODAY, TODAY)).toBe('Dec 16');
  });

  test('a year on or later carries the year; a past date only when over a year back', () => {
    expect(formatDeadlineShort('2027-12-16', TODAY)).toBe('Dec 16, 2027');
    expect(formatDeadlineShort('2028-03-01', TODAY)).toBe('Mar 1, 2028');
    expect(formatDeadlineShort('2026-12-01', TODAY)).toBe('Dec 1');
    expect(formatDeadlineShort('2025-12-20', TODAY)).toBe('Dec 20');
    expect(formatDeadlineShort('2025-12-16', TODAY)).toBe('Dec 16, 2025');
  });
});

describe('goalCardWords', () => {
  const bench = { id: 1, name: 'Barbell Bench Press - Medium Grip', muscle_group: 'chest', category: 'strength' };
  const goal = (extra = {}) => ({
    id: 7, exercise: bench, weight: 225, weight_unit: 'lb', reps: 5, deadline: null,
    best: { value: 247, set: { weight: 195, reps: 8, weight_unit: 'lb' } },
    trend: 'unknown', projected_month: null, deadline_outlook: null, points: [], ...extra,
  });

  test('short name, target and best without the unit', () => {
    expect(goalCardWords(goal(), 'lb', TODAY)).toMatchObject({ name: 'Bench Press', target: '225 × 5', best: 'Best 195 × 8' });
    expect(goalCardWords(goal(), 'kg', TODAY)).toMatchObject({ target: '102.1 × 5', best: 'Best 88.5 × 8' });
    expect(goalCardWords(goal({ best: null }), 'lb', TODAY).best).toBe('No best yet');
  });

  test('two goals that would share a short name keep their full names', () => {
    const dumbbell = { ...bench, id: 2, name: 'Dumbbell Bench Press' };
    const barbell = { ...bench, id: 3, name: 'Barbell Bench Press' };
    const among = [barbell, dumbbell];
    expect(goalCardWords(goal({ exercise: barbell }), 'lb', TODAY, among).name).toBe('Barbell Bench Press');
    expect(goalCardWords(goal({ exercise: dumbbell }), 'lb', TODAY, among).name).toBe('Dumbbell Bench Press');
  });

  test('no deadline: the Lift Trend alone; only rising is strong', () => {
    expect(goalCardWords(goal({ trend: 'rising', projected_month: '2027-02' }), 'lb', TODAY))
      .toMatchObject({ word: 'Rising', when: '', strong: true });
    expect(goalCardWords(goal({ trend: 'stalled' }), 'lb', TODAY)).toMatchObject({ word: 'Steady', when: '', strong: false });
    expect(goalCardWords(goal({ trend: 'falling' }), 'lb', TODAY)).toMatchObject({ word: 'Below your best', strong: false });
  });

  test('a deadline: the trend and the short date; ahead still shows the trend', () => {
    const ahead = goal({ deadline: '2027-03-01', trend: 'rising', projected_month: '2027-02', deadline_outlook: 'ahead' });
    expect(goalCardWords(ahead, 'lb', TODAY)).toMatchObject({ word: 'Rising', when: 'Mar 1', strong: true });
  });

  test('likely after the deadline: "Behind", never strong, whatever the trend', () => {
    const behind = goal({ deadline: '2027-01-01', trend: 'rising', projected_month: '2027-02', deadline_outlook: 'behind' });
    expect(goalCardWords(behind, 'lb', TODAY)).toMatchObject({ word: 'Behind', when: 'Jan 1', strong: false });
  });

  test('the label says it all in full: name, target with unit, date, best, trend, outlook', () => {
    const behind = goal({ deadline: '2027-01-01', trend: 'rising', projected_month: '2027-02', deadline_outlook: 'behind' });
    expect(goalCardWords(behind, 'lb', TODAY).label).toBe(
      'Barbell Bench Press - Medium Grip, goal 225 lb × 5 by Jan 1, 2027. Best 195 lb × 8. Rising. Likely after your date'
    );
    expect(goalCardWords(goal({ best: null }), 'lb', TODAY).label)
      .toBe('Barbell Bench Press - Medium Grip, goal 225 lb × 5. No best yet. Not enough yet to tell');
  });
});

describe('an unknown Lift Trend', () => {
  const goal = (extra) => ({
    id: 1, exercise: { id: 1, name: 'Deadlift' }, weight: '315', weight_unit: 'lb', reps: 5, deadline: null, best: null,
    progress: 0, trend: 'unknown', projected_month: null, deadline_outlook: null, points: [], ...extra,
  });

  test('shows only the deadline, or nothing; the sentence stays in the accessible name', () => {
    const dated = goalCardWords(goal({ deadline: '2027-03-01' }), 'lb', TODAY);
    expect([dated.word, dated.when]).toEqual(['', 'Mar 1']);
    expect(dated.label).toMatch(/Not enough yet to tell/);
    const open = goalCardWords(goal(), 'lb', TODAY);
    expect([open.word, open.when]).toEqual(['', '']);
  });
});

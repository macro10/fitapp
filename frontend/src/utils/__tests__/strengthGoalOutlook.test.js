// A Strength Goal row's outlook words on Progress, and what stands beside them.
import { goalCardWords, goalOutlook } from '../strengthGoal';

const TODAY = '2026-12-16';
// dates and months are worded against today's year
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 12)));
afterEach(() => jest.useRealTimers());
const goal = (over = {}) => ({
  id: 1, exercise: { id: 1, name: 'Bench Press' }, weight: '225', weight_unit: 'lb', reps: 5,
  deadline: null, deadline_outlook: null, projected_month: null, trend: 'unknown', progress: 50, points: [],
  best: { value: 247, set: { weight: 195, reps: 8, weight_unit: 'lb' } },
  ...over,
});

describe('goalOutlook', () => {
  test('with a deadline, ahead: on track for the month of the deadline', () => {
    expect(goalOutlook(goal({ deadline: '2027-02-20', deadline_outlook: 'ahead', projected_month: '2027-01', trend: 'rising' })))
      .toBe('On track for February');
  });

  test('with a deadline, behind: a bit behind for the month of the deadline, not the projected one', () => {
    expect(goalOutlook(goal({ deadline: '2027-02-20', deadline_outlook: 'behind', projected_month: '2027-04', trend: 'rising' })))
      .toBe('A bit behind for February');
  });

  test('the month is the one written in the date, in any time zone', () => {
    expect(goalOutlook(goal({ deadline: '2027-03-01', deadline_outlook: 'ahead' }))).toBe('On track for March');
    expect(goalOutlook(goal({ deadline: '2027-01-31', deadline_outlook: 'behind' }))).toBe('A bit behind for January');
  });

  test('without a deadline: the Lift Trend and the projected month, never "On track"', () => {
    expect(goalOutlook(goal({ projected_month: '2027-02', trend: 'rising' }))).toBe('Rising · around February');
  });

  test.each([['rising', 'Rising'], ['stalled', 'Steady'], ['falling', 'Easing'], ['unknown', '']])(
    'without a deadline or a projected month: the Lift Trend %s reads "%s"', (trend, word) => {
      expect(goalOutlook(goal({ trend }))).toBe(word);
    });

  test('a deadline that cannot be judged yet: the Lift Trend word', () => {
    expect(goalOutlook(goal({ deadline: '2027-02-20', projected_month: '2027-01', trend: 'stalled' }))).toBe('Steady');
    expect(goalOutlook(goal({ deadline: '2027-02-20' }))).toBe('');
  });
});

describe('goalCardWords: the row', () => {
  test('the target with its unit, the best set as "now" without', () => {
    expect(goalCardWords(goal(), 'lb', TODAY)).toMatchObject({ target: '225 lb × 5', now: 'now 195 × 8' });
    expect(goalCardWords(goal({ best: null }), 'lb', TODAY).now).toBe('No best yet');
  });

  test('the outlook, in green only when it is good news', () => {
    expect(goalCardWords(goal({ projected_month: '2027-02', trend: 'rising' }), 'lb', TODAY))
      .toMatchObject({ outlook: 'Rising · around February', strong: true });
    expect(goalCardWords(goal({ trend: 'rising' }), 'lb', TODAY)).toMatchObject({ outlook: 'Rising', strong: true });
    expect(goalCardWords(goal({ deadline: '2027-02-20', deadline_outlook: 'behind', trend: 'rising' }), 'lb', TODAY))
      .toMatchObject({ outlook: 'A bit behind for February', strong: false });
    expect(goalCardWords(goal({ trend: 'falling' }), 'lb', TODAY)).toMatchObject({ outlook: 'Easing', strong: false });
  });

  test('the label reads the same words in full', () => {
    expect(goalCardWords(goal({ deadline: '2027-02-20', deadline_outlook: 'behind', trend: 'rising' }), 'lb', TODAY).label)
      .toBe('Bench Press, goal 225 lb × 5 by Feb 20, 2027. Now 195 lb × 8. A bit behind for February');
    expect(goalCardWords(goal({ best: null }), 'lb', TODAY).label).toBe('Bench Press, goal 225 lb × 5. No best yet. Not enough yet to tell');
  });
});

describe('goalOutlook without a deadline: the Lift Trend, then the projected month', () => {
  test('rising with a projected month', () => {
    expect(goalOutlook(goal({ trend: 'rising', projected_month: '2027-02' }))).toBe('Rising · around February');
  });
  test('each Lift Trend word alone', () => {
    expect(goalOutlook(goal({ trend: 'rising' }))).toBe('Rising');
    expect(goalOutlook(goal({ trend: 'stalled' }))).toBe('Steady');
    expect(goalOutlook(goal({ trend: 'falling' }))).toBe('Easing');
  });
  test('steady with a projected month', () => {
    expect(goalOutlook(goal({ trend: 'stalled', projected_month: '2027-02' }))).toBe('Steady · around February');
  });
  test('an unknown Lift Trend says nothing', () => {
    expect(goalOutlook(goal({ trend: 'unknown' }))).toBe('');
    expect(goalOutlook(goal({ trend: 'unknown', projected_month: '2027-02' }))).toBe('');
  });
  test('never "On track" without a deadline; rising is still good news', () => {
    const words = goalCardWords(goal({ trend: 'rising', projected_month: '2027-02' }), 'lb', TODAY);
    expect(words.outlook).toBe('Rising · around February');
    expect(words.strong).toBe(true);
    expect(goalCardWords(goal({ trend: 'stalled', projected_month: '2027-02' }), 'lb', TODAY).strong).toBe(false);
  });
});

import { crewWeekDays, trainedText, crewWeekWords } from '../crew';

const days = (trained, today = '2026-12-16') => crewWeekDays(trained, today);

test('the week runs Monday to Sunday, with the trained days and today marked', () => {
  const week = days(['2026-12-14', '2026-12-20']);
  expect(week.map((d) => d.letter).join('')).toBe('MTWTFSS');
  expect(week.filter((d) => d.active).map((d) => d.name)).toEqual(['Monday', 'Sunday']);
  expect(week.filter((d) => d.isToday).map((d) => d.name)).toEqual(['Wednesday']);
});

test.each([
  [[], 'no days yet'],
  [['2026-12-14'], 'trained Monday'],
  [['2026-12-14', '2026-12-16'], 'trained Monday and Wednesday'],
  [['2026-12-14', '2026-12-15', '2026-12-16'], 'trained Monday, Tuesday and Wednesday'],
])('%j reads "%s"', (trained, text) => {
  expect(trainedText(days(trained))).toBe(text);
});

describe('crewWeekWords', () => {
  const week = (extra) => ({ trained_days: 9, target: 12, streak: 0, counts_you: true, ...extra });

  test.each([
    ['behind: only the count', {}, { count: '9 of 12 days', line: '', note: '' }],
    ['one week is no streak yet', { streak: 1 }, { count: '9 of 12 days', line: '', note: '' }],
    ['a streak from two', { streak: 2 }, { count: '9 of 12 days', line: '2-week streak', note: '' }],
    ['met', { trained_days: 12 }, { count: '12 of 12 days', line: 'Target met', note: '' }],
    ['more than the target', { trained_days: 14, streak: 6 }, { count: '14 of 12 days', line: 'Target met · 6-week streak', note: '' }],
    ['a target of one', { trained_days: 0, target: 1 }, { count: '0 of 1 day', line: '', note: '' }],
    ['joined midweek', { counts_you: false }, { count: '9 of 12 days', line: '', note: 'Your days count from Monday' }],
    ['no target yet', { trained_days: 3, target: null, counts_you: false },
      { count: '3 days this week', line: '', note: 'Your first shared week starts Monday' }],
    ['no target yet: the note is the only supporting line', { trained_days: 3, target: null, streak: 4, counts_you: false },
      { count: '3 days this week', line: '', note: 'Your first shared week starts Monday' }],
    ['one day, no target yet', { trained_days: 1, target: null, counts_you: false },
      { count: '1 day this week', line: '', note: 'Your first shared week starts Monday' }],
  ])('%s', (_, extra, words) => expect(crewWeekWords(week(extra))).toEqual(words));
});

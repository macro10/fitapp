import { crewWeekDays, trainedText } from '../crew';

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

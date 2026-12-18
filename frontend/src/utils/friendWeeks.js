import { endOfISOWeek } from 'date-fns';
import { toDateKey } from './bodyWeight';
import { crewWeekDays, trainedText } from './crew';
import { parseDay } from './formatDate';
import { formatDayRange } from './isoWeek';

/** A friend's weeks (oldest first, the last one is the week of `today`): [{ key, label, days, text }]. */
export const friendWeeks = (weeks, today) =>
  weeks.map(({ starts_on, trained_days }, i) => {
    const weeksAgo = weeks.length - 1 - i;
    const start = parseDay(starts_on);
    const end = endOfISOWeek(start);
    const days = weeksAgo === 0
      ? crewWeekDays(trained_days, today)
      : crewWeekDays(trained_days, toDateKey(end)).map((day) => ({ ...day, isToday: false }));
    const label = ['This week', 'Last week'][weeksAgo] ?? formatDayRange(start, end);
    const words = weeksAgo > 0 && trained_days.length === 0 ? 'no days' : trainedText(days);
    return { key: starts_on, label, days, text: `${label}: ${words}` };
  });

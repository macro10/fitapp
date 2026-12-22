// Labels for the weekly analytics' ISO weeks ("2026-W51", Monday to Sunday).
import { endOfISOWeek, format, isSameMonth, startOfISOWeek } from 'date-fns';

function weekRange(week) {
  const [year, number] = week.split('-W').map(Number);
  const day = new Date(year, 0, 4 + (number - 1) * 7); // Jan 4 is always in ISO week 1
  return { start: startOfISOWeek(day), end: endOfISOWeek(day) };
}

/** Its Monday as a day key: "2026-12-14". */
export const weekMonday = (week) => format(weekRange(week).start, 'yyyy-MM-dd');

/** Its Monday: "Dec 14". */
export const formatWeekStart = (week) => format(weekRange(week).start, 'MMM d');

/** "Dec 14–20" / "Nov 30–Dec 6". */
export const formatDayRange = (start, end) =>
  `${format(start, 'MMM d')}–${format(end, isSameMonth(start, end) ? 'd' : 'MMM d')}`;

/** "Week of Dec 14–20" / "Week of Nov 30–Dec 6". */
export function formatWeekRange(week) {
  const { start, end } = weekRange(week);
  return `Week of ${formatDayRange(start, end)}`;
}

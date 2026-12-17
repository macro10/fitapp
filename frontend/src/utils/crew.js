import { parseDay } from './formatDate';
import { weekActivity } from './workoutWeeks';

export const CREW_KEY = 'crew'; // kept page: the overview from the server + `today`, the local date it is for
export const CREW_PATH = '/friends/crew';
export const CREW_PRIVACY = "A crew sees each other's names and which days they trained. Nothing else.";

/** A member's week, Mon-Sun: [{ letter, name, active (trained), isToday, isFuture }]. */
export const crewWeekDays = (trainedDays, today) =>
  weekActivity(trainedDays.map((workout_day) => ({ workout_day })), parseDay(today)).days;

/** The dots in words: "trained Monday, Tuesday and Wednesday". */
export function trainedText(days) {
  const names = days.filter((d) => d.active).map((d) => d.name);
  if (names.length === 0) return 'no days yet';
  const last = names.pop();
  return `trained ${names.length ? `${names.join(', ')} and ` : ''}${last}`;
}

/** The server's own words when it has them for the user. */
export const crewErrorText = (err, fallback) =>
  (err?.response?.status === 400 && err.response.data?.error?.message) || fallback;

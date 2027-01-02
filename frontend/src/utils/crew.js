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

const daysText = (n) => (n === 1 ? 'day' : 'days');

/** The Crew's shared week in words. Short of the target it is only the count. */
export function crewWeekWords({ trained_days, target, streak, counts_you }) {
  const facts = [target && trained_days >= target && 'Target met', streak >= 2 && `${streak}-week streak`];
  const line = facts.filter(Boolean).join(' · ');
  if (!target) {
    // before the first shared week the note is the single supporting line
    return { count: `${trained_days} ${daysText(trained_days)} this week`, line: '', note: 'Your first shared week starts Monday' };
  }
  return {
    count: `${trained_days} of ${target} ${daysText(target)}`,
    line,
    note: counts_you ? '' : 'Your days count from Monday',
  };
}

/** The same week in one line, for the row above the Feed. */
export function crewRowText({ trained_days, target }) {
  if (!target) return `${trained_days} ${daysText(trained_days)} so far, shared week starts Monday`;
  const count = `${trained_days} of ${target} ${daysText(target)}`;
  return trained_days >= target ? `Target reached, ${count}` : `${count} this week`;
}

export const targetReachedText = (crewName) => `${crewName} reached its target`;

/** A workout as one of the Crew's days this week: "Day 10 of 12 for Iron Crew"; past the target without it. */
export function crewDayText({ crew, number, target }) {
  if (number === target) return targetReachedText(crew.name);
  return `Day ${number}${number < target ? ` of ${target}` : ''} for ${crew.name}`;
}

/** The server's own words when it has them for the user. */
export const crewErrorText = (err, fallback) =>
  (err?.response?.status === 400 && err.response.data?.error?.message) || fallback;

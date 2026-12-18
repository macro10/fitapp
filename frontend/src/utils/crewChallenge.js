import { formatShortDate } from './formatDate';

export const CHALLENGE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
const GROUP_WORDS = { shoulders: 'shoulder', arms: 'arm', legs: 'leg' }; // "leg sets"

const LIMITS = { days: { min: 1, max: 7 }, sets: { min: 10, max: 1000 } };
const BIG_STEPS_FROM = 200; // sets: by 10 up to here, then by 50

/** The amount one tap further (`direction` 1) or back (-1); the same at either end. */
export function nextAmount(kind, amount, direction) {
  const { min, max } = LIMITS[kind];
  const big = direction > 0 ? amount >= BIG_STEPS_FROM : amount > BIG_STEPS_FROM;
  const step = kind === 'days' ? 1 : big ? 50 : 10;
  return Math.min(Math.max(amount + direction * step, min), max);
}

/** What is counted: "days", "leg sets". */
export const challengeUnit = ({ kind, amount, muscle_group }) => {
  if (kind === 'days') return amount === 1 ? 'day' : 'days';
  return `${GROUP_WORDS[muscle_group] || muscle_group} sets`;
};

export const challengeTitle = (challenge) =>
  `${challenge.kind === 'days' ? 'Everyone trains' : 'Together'} ${challenge.amount} ${challengeUnit(challenge)}`;

/** The same, reached: for the Feed. */
export const challengeReachedText = ({ crew_name, ...challenge }) => {
  const what = `${challenge.amount} ${challengeUnit(challenge)}`;
  return challenge.kind === 'days' ? `${crew_name}: everyone trained ${what}` : `${crew_name} did ${what} together`;
};

function membersText({ members, is_in }) {
  if (members === 1) return is_in ? "You're in" : '1 is in';
  return `${members} are in`;
}

/** Below the title: `lines`, and `bar` (0 to 1; null without progress to show). Nobody is named, a zero isn't counted out. */
export function challengeLines(challenge, weekStartsOn) {
  const { kind, amount, starts_on, progress, your_days } = challenge;
  if (starts_on > weekStartsOn) return { lines: ['Starts Monday', membersText(challenge)], bar: null };
  if (!progress) return { lines: [membersText(challenge)], bar: null };
  const { done, of } = progress;
  if (kind === 'sets') return { lines: [`${done} of ${of}`], bar: Math.min(done / of, 1) };
  return {
    lines: [
      done > 0 ? `${done} of ${of} made it` : membersText(challenge),
      your_days >= amount ? 'You made it' : `You: ${your_days} of ${amount} ${challengeUnit(challenge)}`,
    ],
    bar: Math.min(your_days / amount, 1),
  };
}

/** The Crew card shows it to those in it and to those it can still ask to join. */
export const isOnCard = (challenge) =>
  Boolean(challenge) && (challenge.is_in || (challenge.can_join && !challenge.hidden));

export const weekName = (monday, weekStartsOn) => (monday > weekStartsOn ? 'next week' : 'this week');

export const weekText = (monday, weekStartsOn) => (
  monday > weekStartsOn
    ? `For next week, from Monday, ${formatShortDate(monday)}.`
    : 'For this week. Workouts since Monday count.'
);

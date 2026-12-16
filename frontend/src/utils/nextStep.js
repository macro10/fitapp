// Words for the Next Step card: calm facts, never a reproach. `step` is getNextStep's answer.
import { START_WORKOUT_PATH } from '../components/ui/BottomNav';
import { formatShortDate } from './formatDate';
import { isBodyweight } from './setLoad';
import { formatBest } from './strengthGoal';

const START_WORKOUT = { to: START_WORKOUT_PATH, label: 'Start workout' };

// One or two days, and today not trained yet (next_step_service)
function habitWords({ days_left: days }) {
  return {
    title: days === 1 ? 'One day left for your week' : 'Two days left for your week',
    line: days === 1 ? "Train today and you've hit it." : "Train both and you've hit it.",
    link: START_WORKOUT,
  };
}

function liftWords({ reason, exercise, best, last_trained: last }, unit) {
  const set = formatBest(best, exercise, unit);
  const link = { to: `/exercises/${exercise.id}`, label: 'See this lift' };
  if (reason === 'untrained') {
    return {
      title: `${exercise.name} could use a visit`,
      line: `Last trained ${formatShortDate(last)}.${set ? ` Your best is ${set}.` : ''}`,
      link,
    };
  }
  return {
    title: `${exercise.name} is holding steady${set ? ` at ${set}` : ''}`,
    // body weight can't be made a little lighter
    line: `An extra set ${isBodyweight(exercise) ? '' : 'a little lighter '}can help get it moving again.`,
    link,
  };
}

function muscleWords({ muscle_group: group, last_trained: last, days_since: days, recent_sets: recent, usual_sets: usual }) {
  const name = group[0].toUpperCase() + group.slice(1);
  if (days >= 7) {
    return { title: `${name} could use a visit`, line: `Last trained ${formatShortDate(last)}.`, link: START_WORKOUT };
  }
  return {
    title: `${name} had a lighter week`,
    line: `${recent} ${recent === 1 ? 'set' : 'sets'} in the last 7 days, usually ${usual}.`,
    link: START_WORKOUT,
  };
}

/** { title, line, link: { to, label } } */
export function nextStepWords(step, unit = 'lb') {
  if (step.kind === 'habit') return habitWords(step);
  if (step.kind === 'lift') return liftWords(step, unit);
  return muscleWords(step);
}

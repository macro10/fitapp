// Feed Items for display: grouped by Workout Day, and their headline record in plain words.
// `headline` = { exercise_name, kind, value|null, unit, gain|null, set|null, more_records, more_lifts (other lifts with a record), is_custom }; weights in lb,
// `set` (Estimated 1RM and heaviest) in the unit it was entered in.
import { formatDuration } from './cardio';
import { formatPrValue } from './exerciseDetail';
import { formatWeight } from './weight';

/**
 * Feed Items → [{ day, items, moments }], newest day first (after travel a later workout can have an earlier day).
 * `moments`: what the Crew reached, each with its `day`; while there are `more` items to load, only those within the days loaded.
 */
export function groupByDay(items, moments = [], more = false) {
  const days = new Map();
  for (const item of items) {
    const day = item.workout_day || '';
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(item);
  }
  const oldest = more ? [...days.keys()].filter(Boolean).sort()[0] : '';
  const shown = moments.filter(({ day }) => day >= oldest);
  for (const { day } of shown) if (!days.has(day)) days.set(day, []);
  return [...days]
    .map(([day, dayItems]) => ({ day, items: dayItems, moments: shown.filter((moment) => moment.day === day) }))
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}

const WHAT = {
  heaviest: 'heaviest yet',
  added: 'heaviest added weight yet',
  reps: 'most reps yet',
  distance: 'longest distance yet',
  pace: 'fastest pace yet',
  e1rm: 'strongest yet',
};

/** The real set behind a record: "185 lb × 8"; a bodyweight one "8 × BW + 25 lb". */
export function realSet({ weight, reps, weight_unit, uses_body_weight }, unit) {
  const shown = formatWeight(weight, unit, weight_unit);
  if (!uses_body_weight) return `${shown} × ${reps}`;
  return Number(weight) > 0 ? `${reps} × BW + ${shown}` : `${reps} × BW`;
}

function valueText(headline, unit) {
  if (headline.kind === 'e1rm') return headline.set ? realSet(headline.set, unit) : '';
  if (headline.kind === 'heaviest' && headline.set) return realSet(headline.set, unit);
  const value = formatPrValue(headline, headline.value, unit);
  return headline.kind === 'added' ? `BW + ${value}` : value;
}

/** A headline record as { value: "325 lb", what: "heaviest yet" }; value '' when it is hidden from the viewer. */
export function headlineText(headline, unit) {
  return { value: valueText(headline, unit), what: WHAT[headline.kind] || 'best yet' };
}

/**
 * What the record gained: "+10 lb", "+2 reps", "20 sec/km faster"; '' when unknown or too small to show.
 * None for an Estimated 1RM: the estimate gained it, not the set shown.
 */
export function gainText({ kind, gain, unit: gainUnit }, unit) {
  if (gain == null || kind === 'e1rm') return '';
  if (kind === 'pace') {
    const sec = Math.round(gain);
    if (sec < 1) return '';
    return sec < 60 ? `${sec} sec/${gainUnit} faster` : `${formatDuration(sec)}/${gainUnit} faster`;
  }
  const text = formatPrValue({ kind, unit: gainUnit }, gain, unit);
  return parseFloat(text) > 0 ? `+${text}` : '';
}

/**
 * A headline record in words, for screen readers (the card shows the value, the gain and the lift only):
 * "Landmine Press, heaviest yet, 105 lb, 5 lb more than before, 2 more records".
 */
export function recordLabel(headline, unit) {
  const { value, what } = headlineText(headline, unit);
  const gain = gainText(headline, unit);
  const gained = gain.startsWith('+') ? `${gain.slice(1)} more than before` : gain;
  // what the card's "+N more" counts: the other lifts with a record
  const lifts = headline.more_lifts > 0 ? headline.more_lifts : 0;
  const more = lifts ? `records on ${lifts} more lift${lifts === 1 ? '' : 's'}` : '';
  return [`${headline.exercise_name}, ${what}`, value, gained, more].filter(Boolean).join(', ');
}

const listed = (words) => [words.slice(0, -1).join(', '), words[words.length - 1]].filter(Boolean).join(' and ');

/** What a workout trained, for screen readers: "Trained back and arms, also shoulders"; '' for nothing or unknown. */
export function trainedText(muscles) {
  if (!muscles?.main.length) return '';
  const also = muscles.secondary.length ? `, also ${listed(muscles.secondary)}` : '';
  return `Trained ${listed(muscles.main)}${also}`;
}

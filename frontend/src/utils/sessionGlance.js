// Words and small numbers of the Session Glance (the summary card on the workout view), from
// GET /api/workouts/:id/glance/. Pure: the card only lays them out. Calm words, "-" is a plain minus.

import { formatWeightNumber, normalizeUnit } from './weight';

const MAX_MARKS = 8;
const MAX_RINGS = 3;
const UP_KINDS = ['up', 'best'];

const list = (value) => (Array.isArray(value) ? value : []);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "chest" -> "Chest": the short name of an area. */
export function areaName(group) {
  const text = `${group || ''}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** "Chest + Arms": the kind of session, from the glance's areas. */
export const kindName = (areas) => list(areas).map((area) => areaName(area.muscle_group)).join(' + ');

/** Whether the glance has anything for a summary card (a workout without a strength lift has none). */
export const hasSummary = (glance) => list(glance?.lifts).length > 0 && list(glance?.areas).length > 0 && !!glance?.volume;

/** No earlier session of the same kind. */
export const isFirstOfKind = (volume) => volume?.previous_total == null;

/** "+9%", "-4%", "0%"; null when there is nothing to compare with (the card then shows the volume itself). */
export function changeText(volume) {
  const pct = volume?.change_pct;
  if (pct == null || !Number.isFinite(Number(pct))) return null;
  const n = Math.round(Number(pct));
  return `${n > 0 ? '+' : ''}${n}%`;
}

/** Green only for a real gain. */
export const changeIsUp = (volume) => Number(volume?.change_pct) >= 1;

/** "vs last Chest day" | "First Chest day" | "Chest day" (the last one had no volume to compare with). */
export function volumeCaption(areas, volume) {
  const kind = kindName(areas);
  if (isFirstOfKind(volume)) return `First ${kind} day`;
  return changeText(volume) == null ? `${kind} day` : `vs last ${kind} day`;
}

/** The longest wording the caption can have: the card keeps this much room for it, so its height never depends on the answer. */
export const captionRoom = (areas) => `vs last ${kindName(areas)} day`;

/** What the bars say, for screen readers. */
export function barsLabel(areas, volume) {
  const kind = kindName(areas).replace(/ \+ /g, ' and ');
  const count = list(volume?.series).length;
  if (isFirstOfKind(volume) || count < 2) return `Volume of this ${kind} session, the first of its kind.`;
  const pct = Math.round(Number(volume?.change_pct));
  let versus = '';
  if (volume?.change_pct != null && Number.isFinite(pct)) {
    versus = pct === 0 ? ' This one is about the same as the one before.'
      : ` This one is ${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than the one before.`;
  }
  return `Volume of your last ${count} ${kind} sessions.${versus}`;
}

/** Bar heights 0..1 (the tallest is 1, a session with volume never below 0.08), oldest first; the last is this workout. */
export function barHeights(volume) {
  const totals = list(volume?.series).map((point) => Math.max(0, Number(point.total_volume) || 0));
  const top = Math.max(...totals, 0);
  return totals.map((total) => (top > 0 && total > 0 ? Math.max(0.08, total / top) : 0));
}

/** One mark per lift in order: up|same|lower|new|best. More than 8 lifts: 7 marks and how many more. */
export function liftMarks(lifts) {
  const kinds = list(lifts).map((lift) => lift?.change?.kind || 'same');
  if (kinds.length <= MAX_MARKS) return { marks: kinds, more: 0 };
  return { marks: kinds.slice(0, MAX_MARKS - 1), more: kinds.length - (MAX_MARKS - 1) };
}

/** A mark is filled green for a gain (a best is one), an outline otherwise. */
export const markIsUp = (kind) => UP_KINDS.includes(kind);

const countUp = (lifts) => list(lifts).filter((lift) => markIsUp(lift?.change?.kind)).length;

/** "2 of 4 lifts up" (a best counts as up). */
export function liftsCaption(lifts) {
  const total = list(lifts).length;
  return `${countUp(lifts)} of ${total} ${total === 1 ? 'lift' : 'lifts'} up`;
}

/** "1 lift up, 2 the same, 1 new": the marks in words. */
export function marksLabel(lifts) {
  const count = (kind) => list(lifts).filter((lift) => (lift?.change?.kind || 'same') === kind).length;
  const up = countUp(lifts);
  const parts = [
    up && `${plural(up, 'lift')} up`,
    count('same') && `${count('same')} the same`,
    count('lower') && `${count('lower')} lower`,
    count('new') && `${count('new')} new`,
  ].filter(Boolean);
  return parts.join(', ') || 'No lifts';
}

/** The areas that get a ring (three at most). */
export const ringAreas = (areas) => list(areas).slice(0, MAX_RINGS);

const hasUsual = (area) => area?.usual_sets != null && Number(area.usual_sets) > 0;

/** The number inside a ring: sets in the last 7 days, a whole number like the Area page (10.5 → 11); the arc keeps the exact value. */
export const ringNumber = (area) => `${Math.round(Number(area?.recent_sets) || 0)}`;

/** How much of the ring is filled, 0..1: recent against usual, full at most; nothing without a usual. */
export function ringFraction(area) {
  if (!hasUsual(area)) return 0;
  return Math.min(1, Math.max(0, Number(area.recent_sets) || 0) / Number(area.usual_sets));
}

/** "usual 10" | "no usual yet". A whole number like the Area page (4.1 → 4, never 0); the ring's arc keeps the exact value. */
export const usualCaption = (area) => (hasUsual(area) ? `usual ${Math.max(1, Math.round(Number(area.usual_sets)))}` : 'no usual yet');

/** With one area the ring has room for what the number is. */
export const SINGLE_RING_CAPTION = 'sets, last 7 days';

/** The ring link in words: "Chest: 6 sets in the last 7 days, usual 10". */
export function ringLabel(area) {
  const sets = Number(ringNumber(area));
  return `${areaName(area?.muscle_group)}: ${sets} ${sets === 1 ? 'set' : 'sets'} in the last 7 days, ${usualCaption(area)}`;
}

/**
 * A placeholder glance with the shape the real one will have: the workout's trained areas (names or
 * { muscle_group }) and one mark per lift. The skeleton draws the card from it with everything hidden.
 */
export function ghostGlance(areas, liftCount) {
  const groups = list(areas).map((area) => (typeof area === 'string' ? area : area?.muscle_group)).filter(Boolean);
  return {
    areas: groups.map((muscle_group) => ({ muscle_group, recent_sets: 0, usual_sets: 10 })),
    lifts: Array.from({ length: Math.max(1, Number(liftCount) || 0) }, () => ({ change: { kind: 'same' } })),
    volume: { total: 0, previous_total: 1, change_pct: 0, series: [] },
  };
}

// ---- Lift rows (session-glance 03): the chip and the trend line of one lift ----

/** The glance's lift of a performed exercise (strength rows only), or null. */
export function liftOf(glance, pe) {
  if (pe?.id == null) return null;
  return list(glance?.lifts).find((lift) => lift?.performed_exercise_id === pe.id) || null;
}

/** Green only for a gain (a best is one). */
export const chipIsUp = (change, unit) => markIsUp(shownKind(change, unit));

/** The longest usual chip: a row keeps this much room before the glance answers, so nothing moves when it does. */
export const CHIP_ROOM = '+12.5 lb';

// "5 lb" | "3 reps" | "1 rep" | "2%": how much, without a sign; '' when the glance gave no amount.
function amountText(change, unit) {
  const amount = Math.abs(Number(change?.amount));
  if (change?.amount == null || !Number.isFinite(amount)) return '';
  if (change.by === 'weight') {
    const number = formatWeightNumber(amount, unit, normalizeUnit(change.unit || unit));
    return number ? `${number} ${normalizeUnit(unit)}` : '';
  }
  if (change.by === 'reps') return plural(Math.round(amount), 'rep');
  if (change.by === 'pct') return `${Math.round(amount)}%`;
  return '';
}

// An amount that shows as 0 in the viewer's unit ("0 kg") is no change to the eye.
const showsZero = (change, unit) => parseFloat(amountText(change, unit)) === 0;

// The kind a row shows: up or lower by an amount that shows as 0 reads as "same".
function shownKind(change, unit) {
  const kind = change?.kind;
  return (kind === 'up' || kind === 'lower') && showsZero(change, unit) ? 'same' : kind;
}

/** The chip of a lift row: "+5 lb" | "+3 reps" | "+2%" | "Same" | "-2 reps" | "Best" | "New"; '' without a change. */
export function chipText(change, unit) {
  switch (shownKind(change, unit)) {
    case 'best': return 'Best';
    case 'new': return 'New';
    case 'same': return 'Same';
    case 'up': return amountText(change, unit) ? `+${amountText(change, unit)}` : 'Up';
    case 'lower': return amountText(change, unit) ? `-${amountText(change, unit)}` : 'Lower';
    default: return '';
  }
}

/** The chip in words: "up 5 lb vs last time" | "same as last time" | "down 2 reps vs last time" | "a new best" | "first time". */
export function changeWords(change, unit) {
  const amount = amountText(change, unit);
  const versus = (word) => `${word}${amount ? ` ${amount}` : ''} vs last time`;
  // a best can be lower than last time (heavier for fewer reps): then it is only a best
  const gained = Boolean(amount) && Number(change?.amount) > 0 && !showsZero(change, unit);
  switch (shownKind(change, unit)) {
    case 'best': return gained ? `a new best, ${versus('up')}` : 'a new best';
    case 'new': return 'first time';
    case 'same': return 'same as last time';
    case 'up': return versus('up');
    case 'lower': return versus('down');
    default: return '';
  }
}

/** The accessible name of a lift row: "Bench Press, up 5 lb vs last time"; the name alone without a change. */
export function liftRowLabel(name, change, unit) {
  const words = changeWords(change, unit);
  return words ? `${name}, ${words}` : name;
}

/**
 * The trend line's points in a width x height box, oldest left: higher values higher up, `pad` kept free on every
 * side (room for the last point's dot). One point sits at the right in the middle; a flat series is a level line.
 */
export function trendPoints(series, { width, height, pad = 4 }) {
  const values = list(series).filter((point) => point?.value != null && Number.isFinite(Number(point.value))).map((point) => Number(point.value));
  if (!values.length) return [];
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const round = (n) => Math.round(n * 10) / 10;
  const x = (i) => (values.length === 1 ? width - pad : pad + (i * (width - 2 * pad)) / (values.length - 1));
  const y = (value) => (span > 0 ? height - pad - ((value - low) / span) * (height - 2 * pad) : height / 2);
  return values.map((value, i) => ({ x: round(x(i)), y: round(y(value)) }));
}

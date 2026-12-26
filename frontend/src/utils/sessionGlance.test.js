import {
  areaName, kindName, hasSummary, isFirstOfKind, changeText, changeIsUp, volumeCaption, barsLabel, barHeights,
  liftMarks, markIsUp, liftsCaption, marksLabel, ringAreas, ghostGlance, captionRoom, ringNumber, ringFraction, usualCaption, ringLabel,
} from './sessionGlance';

const area = (muscle_group, recent_sets = 6, usual_sets = 10) => ({ muscle_group, recent_sets, usual_sets, state: 'usual' });
const lift = (kind) => ({ change: { kind } });
const lifts = (...kinds) => kinds.map(lift);
const volume = (change_pct, previous_total = 5000, points = 3) => ({
  total: 5420, previous_total, change_pct,
  series: Array.from({ length: points }, (_, i) => ({ workout_id: i, workout_day: '2026-12-01', total_volume: 1000 * (i + 1) })),
});

describe('sessionGlance words', () => {
  test('area and kind names', () => {
    expect(areaName('chest')).toBe('Chest');
    expect(kindName([area('chest'), area('arms')])).toBe('Chest + Arms');
    expect(kindName(undefined)).toBe('');
  });

  test('a summary needs lifts, areas and volume', () => {
    expect(hasSummary({ areas: [area('chest')], lifts: lifts('up'), volume: volume(2) })).toBe(true);
    expect(hasSummary({ areas: [], lifts: [], volume: volume(null, null) })).toBe(false);
    expect(hasSummary(null)).toBe(false);
  });

  test('change text: plus for a gain, a plain minus, null without a comparison', () => {
    expect(changeText(volume(9))).toBe('+9%');
    expect(changeText(volume(-4))).toBe('-4%');
    expect(changeText(volume(0))).toBe('0%');
    expect(changeText(volume(null, null))).toBeNull();
    expect(changeText(volume(null, 0))).toBeNull();
  });

  test('only a gain of 1% or more is up', () => {
    expect(changeIsUp(volume(1))).toBe(true);
    expect(changeIsUp(volume(0))).toBe(false);
    expect(changeIsUp(volume(-4))).toBe(false);
    expect(changeIsUp(volume(null, null))).toBe(false);
  });

  test('captions', () => {
    expect(volumeCaption([area('chest')], volume(9))).toBe('vs last Chest day');
    expect(volumeCaption([area('chest'), area('arms')], volume(-4))).toBe('vs last Chest + Arms day');
    expect(volumeCaption([area('chest')], volume(null, null, 1))).toBe('First Chest day');
    expect(isFirstOfKind(volume(null, null, 1))).toBe(true);
    // the last one had no volume: nothing to compare with, but it is not the first
    expect(isFirstOfKind(volume(null, 0))).toBe(false);
    expect(volumeCaption([area('chest')], volume(null, 0))).toBe('Chest day');
  });

  test('bars label', () => {
    expect(barsLabel([area('chest'), area('arms')], volume(9, 5000, 6)))
      .toBe('Volume of your last 6 Chest and Arms sessions. This one is 9% more than the one before.');
    expect(barsLabel([area('chest')], volume(-4))).toBe('Volume of your last 3 Chest sessions. This one is 4% less than the one before.');
    expect(barsLabel([area('chest')], volume(0))).toMatch(/about the same as the one before\.$/);
    expect(barsLabel([area('chest')], volume(null, 0))).toBe('Volume of your last 3 Chest sessions.');
    expect(barsLabel([area('chest')], volume(null, null, 1))).toBe('Volume of this Chest session, the first of its kind.');
  });

  test('bar heights are relative to the tallest', () => {
    expect(barHeights(volume(9))).toEqual([1 / 3, 2 / 3, 1]);
    expect(barHeights({ series: [{ total_volume: 0 }, { total_volume: 10 }, { total_volume: 1000 }] })).toEqual([0, 0.08, 1]);
    expect(barHeights({ series: [{ total_volume: 0 }] })).toEqual([0]);
    expect(barHeights(null)).toEqual([]);
  });
});

describe('sessionGlance marks', () => {
  test('one mark per lift, in order', () => {
    expect(liftMarks(lifts('up', 'same', 'lower', 'new', 'best'))).toEqual({ marks: ['up', 'same', 'lower', 'new', 'best'], more: 0 });
    expect(liftMarks(lifts(...Array(8).fill('same')))).toEqual({ marks: Array(8).fill('same'), more: 0 });
  });

  test('more than 8 lifts: 7 marks and the rest as a number', () => {
    expect(liftMarks(lifts(...Array(9).fill('up')))).toEqual({ marks: Array(7).fill('up'), more: 2 });
    expect(liftMarks(lifts(...Array(12).fill('new'))).more).toBe(5);
  });

  test('a best counts as up', () => {
    expect(markIsUp('best')).toBe(true);
    expect(markIsUp('up')).toBe(true);
    expect(['same', 'lower', 'new'].some(markIsUp)).toBe(false);
    expect(liftsCaption(lifts('up', 'best', 'same', 'new'))).toBe('2 of 4 lifts up');
    expect(liftsCaption(lifts('lower'))).toBe('0 of 1 lift up');
  });

  test('marks in words', () => {
    expect(marksLabel(lifts('best', 'same', 'same', 'new'))).toBe('1 lift up, 2 the same, 1 new');
    expect(marksLabel(lifts('up', 'best', 'lower'))).toBe('2 lifts up, 1 lower');
  });
});

describe('sessionGlance rings', () => {
  test('three rings at most', () => {
    expect(ringAreas([area('chest'), area('back'), area('arms'), area('core')]).map((a) => a.muscle_group)).toEqual(['chest', 'back', 'arms']);
  });

  test('arc is recent against usual, full at most', () => {
    expect(ringFraction(area('chest', 6, 10))).toBeCloseTo(0.6);
    expect(ringFraction(area('chest', 14, 10))).toBe(1);
    expect(ringFraction(area('chest', 6, null))).toBe(0);
    expect(ringFraction(area('chest', 6, 0))).toBe(0);
  });

  test('number and captions', () => {
    expect(ringNumber(area('chest', 6.5))).toBe('7');
    expect(ringNumber(area('back', 10.5))).toBe('11');
    expect(ringNumber(area('back', 10.4))).toBe('10');
    expect(ringLabel(area('back', 10.5, 8.1))).toBe('Back: 11 sets in the last 7 days, usual 8');
    expect(ringNumber(area('chest', 6))).toBe('6');
    expect(usualCaption(area('chest', 6, 10))).toBe('usual 10');
    expect(usualCaption(area('chest', 6, 4.1))).toBe('usual 4');
    expect(usualCaption(area('chest', 6, 4.5))).toBe('usual 5');
    expect(usualCaption(area('chest', 6, 0.3))).toBe('usual 1');
    expect(ringFraction(area('chest', 2.05, 4.1))).toBeCloseTo(0.5);
    expect(ringLabel(area('chest', 6, 4.1))).toBe('Chest: 6 sets in the last 7 days, usual 4');
    expect(usualCaption(area('chest', 6, null))).toBe('no usual yet');
    expect(ringLabel(area('chest', 6, 10))).toBe('Chest: 6 sets in the last 7 days, usual 10');
    expect(ringLabel(area('arms', 1, null))).toBe('Arms: 1 set in the last 7 days, no usual yet');
  });
});

describe('the skeleton has the shape of the card to come', () => {
  test('one ring per trained area and one mark per lift, from names or area objects', () => {
    const ghost = ghostGlance(['chest', { muscle_group: 'back' }], 3);
    expect(ghost.areas.map((a) => a.muscle_group)).toEqual(['chest', 'back']);
    expect(liftMarks(ghost.lifts).marks).toHaveLength(3);
    expect(hasSummary(ghost)).toBe(true);
    expect(liftMarks(ghostGlance(['chest'], 10.0).lifts)).toEqual({ marks: Array(7).fill('same'), more: 3 });
    expect(ghostGlance(['chest'], 0).lifts).toHaveLength(1);
  });

  test('it holds the two-line headline and the caption room is the longest caption', () => {
    const ghost = ghostGlance(['chest', 'back'], 2);
    expect(changeText(ghost.volume)).not.toBeNull();
    expect(captionRoom(ghost.areas)).toBe('vs last Chest + Back day');
    expect(volumeCaption(ghost.areas, ghost.volume)).toBe(captionRoom(ghost.areas));
    expect(captionRoom(ghost.areas).length).toBeGreaterThan(volumeCaption(ghost.areas, { previous_total: null }).length);
  });
});

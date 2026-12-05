import {
  DRAFTS_STORAGE_KEY,
  LEGACY_WORKOUT_KEY,
  LEGACY_EXERCISE_KEY,
  LEGACY_REST_TIMER_KEY,
  newDraft,
  saveDraft,
  getDraft,
  deleteDraft,
  listDrafts,
  isDraftEmpty,
  draftExerciseCount,
  migrateLegacyDraft,
  pruneEmptyDrafts,
} from '../workoutDrafts';

const ex = (id, exercise = 1) => ({
  id, exercise, sets: 1, reps_per_set: [10], weights_per_set: [100],
});

beforeEach(() => localStorage.clear());

describe('draft storage', () => {
  test('create/update/get round-trips a draft', () => {
    const d = newDraft('a', new Date('2026-12-01T10:00:00Z'));
    saveDraft({ ...d, exercises: [ex('e1')] });
    expect(getDraft('a').exercises).toHaveLength(1);

    saveDraft({ ...getDraft('a'), name: 'Leg Day', isCustomName: true });
    const got = getDraft('a');
    expect(got.name).toBe('Leg Day');
    expect(got.exercises).toHaveLength(1);
    expect(got.createdAt).toBe('2026-12-01T10:00:00.000Z');
  });

  test('drafts are isolated from each other', () => {
    saveDraft({ ...newDraft('a'), exercises: [ex('e1')], restTimerStart: 111 });
    saveDraft({
      ...newDraft('b'),
      current: { exercise: { id: 2 }, sets: [{ id: 's', reps: 5, weight: 50 }], step: 2 },
      restTimerStart: 222,
    });

    saveDraft({ ...getDraft('a'), exercises: [ex('e1'), ex('e2')] });

    expect(getDraft('a').exercises).toHaveLength(2);
    expect(getDraft('a').restTimerStart).toBe(111);
    expect(getDraft('b').exercises).toHaveLength(0);
    expect(getDraft('b').current.sets).toHaveLength(1);
    expect(getDraft('b').restTimerStart).toBe(222);
  });

  test('delete removes only the target draft', () => {
    saveDraft({ ...newDraft('a'), exercises: [ex('e1')] });
    saveDraft({ ...newDraft('b'), exercises: [ex('e2')] });
    deleteDraft('a');
    expect(getDraft('a')).toBeNull();
    expect(getDraft('b')).not.toBeNull();
    deleteDraft('b');
    expect(localStorage.getItem(DRAFTS_STORAGE_KEY)).toBeNull();
  });

  test('listDrafts returns newest first', () => {
    saveDraft({ ...newDraft('old', new Date('2026-12-01T10:00:00Z')), exercises: [ex('e')] });
    saveDraft({ ...newDraft('new', new Date('2026-12-03T10:00:00Z')), exercises: [ex('e')] });
    saveDraft({ ...newDraft('mid', new Date('2026-12-02T10:00:00Z')), exercises: [ex('e')] });
    expect(listDrafts().map((d) => d.id)).toEqual(['new', 'mid', 'old']);
  });

  test('corrupt storage reads as no drafts', () => {
    localStorage.setItem(DRAFTS_STORAGE_KEY, '{not json');
    expect(listDrafts()).toEqual([]);
  });
});

describe('empty rules', () => {
  test('fresh draft is empty', () => {
    expect(isDraftEmpty(newDraft())).toBe(true);
  });
  test('selected exercise with no sets is still empty', () => {
    expect(isDraftEmpty({ ...newDraft(), current: { exercise: { id: 1 }, sets: [], step: 1 } })).toBe(true);
  });
  test('exercises, sets, or a custom name make it non-empty', () => {
    expect(isDraftEmpty({ ...newDraft(), exercises: [ex('e')] })).toBe(false);
    expect(isDraftEmpty({ ...newDraft(), current: { exercise: { id: 1 }, sets: [{ reps: 1, weight: 1 }], step: 2 } })).toBe(false);
    expect(isDraftEmpty({ ...newDraft(), name: 'Push', isCustomName: true })).toBe(false);
  });
  test('custom flag with default name is empty', () => {
    expect(isDraftEmpty({ ...newDraft(), isCustomName: true })).toBe(true);
  });
  test('exercise count includes in-progress exercise once it has sets', () => {
    const d = { ...newDraft(), exercises: [ex('e')], current: { exercise: { id: 1 }, sets: [{ reps: 1, weight: 1 }], step: 2 } };
    expect(draftExerciseCount(d)).toBe(2);
    expect(draftExerciseCount({ ...d, current: { exercise: { id: 1 }, sets: [], step: 1 } })).toBe(1);
  });
  test('pruneEmptyDrafts drops only empty drafts', () => {
    saveDraft(newDraft('empty'));
    saveDraft({ ...newDraft('full'), exercises: [ex('e')] });
    expect(pruneEmptyDrafts().map((d) => d.id)).toEqual(['full']);
    expect(getDraft('empty')).toBeNull();
  });
});

describe('legacy migration', () => {
  test('old single-draft storage becomes one draft and old keys are removed', () => {
    localStorage.setItem(LEGACY_WORKOUT_KEY, JSON.stringify({
      exercises: [{ exercise: 3, sets: 1, reps_per_set: [8], weights_per_set: [135] }],
      name: 'My Push', isCustomName: true,
    }));
    localStorage.setItem(LEGACY_EXERCISE_KEY, JSON.stringify({
      exercise: { id: 4, name: 'Dip' }, sets: [{ reps: 10, weight: 0 }], step: 2,
    }));
    localStorage.setItem(LEGACY_REST_TIMER_KEY, '12345');

    const drafts = listDrafts();
    expect(drafts).toHaveLength(1);
    const d = drafts[0];
    expect(d.name).toBe('My Push');
    expect(d.isCustomName).toBe(true);
    expect(d.exercises).toHaveLength(1);
    expect(d.exercises[0].id).toBeTruthy();
    expect(d.current.exercise.name).toBe('Dip');
    expect(d.current.sets[0].id).toBeTruthy();
    expect(d.current.step).toBe(2);
    expect(d.restTimerStart).toBe(12345);

    expect(localStorage.getItem(LEGACY_WORKOUT_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_EXERCISE_KEY)).toBeNull();
    expect(localStorage.getItem(LEGACY_REST_TIMER_KEY)).toBeNull();
    // idempotent
    expect(listDrafts()).toHaveLength(1);
  });

  test('legacy array format migrates', () => {
    localStorage.setItem(LEGACY_WORKOUT_KEY, JSON.stringify([ex('e1')]));
    const d = migrateLegacyDraft();
    expect(d.exercises).toHaveLength(1);
    expect(d.name).toBe('Untitled Workout');
  });

  test('empty legacy state migrates to nothing but is cleaned up', () => {
    localStorage.setItem(LEGACY_WORKOUT_KEY, JSON.stringify({ exercises: [], name: 'Untitled Workout', isCustomName: false }));
    expect(listDrafts()).toEqual([]);
    expect(localStorage.getItem(LEGACY_WORKOUT_KEY)).toBeNull();
  });

  test('migration keeps existing drafts', () => {
    saveDraft({ ...newDraft('a'), exercises: [ex('e')] });
    localStorage.setItem(LEGACY_WORKOUT_KEY, JSON.stringify([ex('e1')]));
    expect(listDrafts()).toHaveLength(2);
  });
});

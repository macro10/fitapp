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
  draftFromTemplate,
  withTemplateTitle,
  draftDisplayName,
  latestResumableDraft,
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
  test('an open exercise without sets is worth resuming', () => {
    expect(isDraftEmpty({ ...newDraft(), current: { exercise: { id: 1 }, sets: [], step: 1 } })).toBe(false);
    // a reopened cardio entry lives only in current (no sets) and must keep the draft
    expect(isDraftEmpty({ ...newDraft(), current: { exercise: { id: 4 }, sets: [], step: 1, returnIndex: 0, returnEntry: { exercise: 4, duration_sec: 1800 } } })).toBe(false);
  });
  test('exercises, sets, or a custom name make it non-empty', () => {
    expect(isDraftEmpty({ ...newDraft(), exercises: [ex('e')] })).toBe(false);
    expect(isDraftEmpty({ ...newDraft(), current: { exercise: { id: 1 }, sets: [{ reps: 1, weight: 1 }], step: 2 } })).toBe(false);
    expect(isDraftEmpty({ ...newDraft(), name: 'Push', isCustomName: true })).toBe(false);
  });
  test('custom flag with default name is empty', () => {
    expect(isDraftEmpty({ ...newDraft(), isCustomName: true })).toBe(true);
  });
  test('exercise count includes the open exercise, with or without sets', () => {
    const d = { ...newDraft(), exercises: [ex('e')], current: { exercise: { id: 1 }, sets: [{ reps: 1, weight: 1 }], step: 2 } };
    expect(draftExerciseCount(d)).toBe(2);
    expect(draftExerciseCount({ ...d, current: { exercise: { id: 1 }, sets: [], step: 1 } })).toBe(2);
  });
  test('exercise count counts an open exercise from the queue once', () => {
    const queue = [{ id: 'q1', exercise: { id: 1 } }, { id: 'q2', exercise: { id: 2 } }];
    expect(draftExerciseCount({ ...newDraft(), queue, current: { exercise: { id: 1 }, sets: [], step: 2 } })).toBe(2);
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

describe('draftFromTemplate', () => {
  it('queued superset members keep their group; plain ones get none', () => {
    const d = draftFromTemplate({ name: 'SS', exercises: [
      { exercise: { id: 1 }, order: 0, target_sets: 3, superset_group: 4 },
      { exercise: { id: 2 }, order: 1, target_sets: 2, superset_group: 4 },
      { exercise: { id: 3 }, order: 2, target_sets: 5, superset_group: null },
    ] });
    expect(d.queue.map((q) => q.superset_group ?? null)).toEqual([4, 4, null]);
    expect('superset_group' in d.queue[2]).toBe(false);
  });

  const template = {
    name: 'Push',
    exercises: [
      { id: 2, exercise: { id: 20, name: 'B' }, order: 1, target_sets: 2 },
      { id: 1, exercise: { id: 10, name: 'A' }, order: 0, target_sets: 3 },
    ],
  };

  test('queues template exercises in order with target sets, nothing logged, titled by template', () => {
    const d = draftFromTemplate(template, 'tid');
    expect(d.id).toBe('tid');
    expect(d.queue.map((q) => [q.exercise.id, q.target_sets])).toEqual([[10, 3], [20, 2]]);
    expect(d.queue.every((q) => q.id)).toBe(true);
    expect(d.exercises).toEqual([]);
    expect(d.isCustomName).toBe(true);
    expect(d.name).toBe('Push');
  });

  test('a nameless template keeps the auto-name', () => {
    const d = draftFromTemplate({ name: '  ', exercises: [] });
    expect(d.isCustomName).toBe(false);
    expect(d.name).toBe('Untitled Workout');
  });

  test('withTemplateTitle titles old default-named template drafts only', () => {
    const old = { ...newDraft('o'), templateName: 'Push' };
    expect(withTemplateTitle(old)).toMatchObject({ name: 'Push', isCustomName: true });
    const renamed = { ...old, name: 'Chest Workout' };
    expect(withTemplateTitle(renamed)).toBe(renamed);
    const custom = { ...old, name: 'Mine', isCustomName: true };
    expect(withTemplateTitle(custom)).toBe(custom);
    const plain = newDraft('p');
    expect(withTemplateTitle(plain)).toBe(plain);
  });

  test('a draft with only a queue is worth resuming', () => {
    expect(isDraftEmpty(draftFromTemplate(template))).toBe(false);
    expect(isDraftEmpty({ ...draftFromTemplate(template), queue: [] })).toBe(true);
  });
});

test('template drafts count queued exercises and are labelled by template until named', () => {
  const d = draftFromTemplate({ name: 'Push', exercises: [{ exercise: { id: 1 }, order: 0, target_sets: 3 }] });
  expect(draftExerciseCount(d)).toBe(1);
  expect(draftDisplayName(d)).toBe('Push');
  expect(draftDisplayName({ ...d, name: 'Chest Workout' })).toBe('Chest Workout');
  expect(draftDisplayName(newDraft())).toBe('Untitled Workout');
});

describe('latestResumableDraft', () => {
  test('null when there are no drafts or only empty ones', () => {
    expect(latestResumableDraft()).toBeNull();
    saveDraft(newDraft('empty'));
    expect(latestResumableDraft()).toBeNull();
  });

  test('picks the most recently updated non-empty draft, not the newest started', () => {
    saveDraft({ ...newDraft('old', new Date('2026-01-01T10:00:00Z')), exercises: [ex('a')] }, new Date('2026-01-01T12:00:00Z'));
    saveDraft({ ...newDraft('new', new Date('2026-01-01T11:00:00Z')), exercises: [ex('b')] }, new Date('2026-01-01T11:30:00Z'));
    saveDraft(newDraft('blank', new Date('2026-01-01T13:00:00Z')), new Date('2026-01-01T13:00:00Z'));
    expect(latestResumableDraft().id).toBe('old');
  });
});

describe('cardio entries in drafts', () => {
  const cardio = (id) => ({
    id, exercise: 4, sets: 0, reps_per_set: [], weights_per_set: [],
    duration_sec: 1800, distance: 3.1, distance_unit: 'mi',
  });

  test('cardio fields round-trip and the entry counts as an exercise worth resuming', () => {
    saveDraft({ ...newDraft('c'), exercises: [ex('e1'), cardio('c1')] });
    const d = getDraft('c');
    expect(d.exercises[1]).toEqual(cardio('c1'));
    expect(isDraftEmpty(d)).toBe(false);
    expect(draftExerciseCount(d)).toBe(2);
    expect(latestResumableDraft().id).toBe('c');
  });

  test('a pre-cardio draft (entries without cardio fields) still loads unchanged', () => {
    const old = { ...newDraft('old'), exercises: [ex('e1')] };
    localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify({ old }));
    expect(getDraft('old').exercises).toEqual([ex('e1')]);
    expect(isDraftEmpty(getDraft('old'))).toBe(false);
  });
});

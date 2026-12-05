// In-progress workouts ("drafts"), kept client-side in localStorage keyed by draft id.
//
// Draft shape:
// {
//   id, createdAt, updatedAt,          // ISO strings
//   name, isCustomName,                // workout name (auto-named unless custom)
//   exercises: [...],                  // completed exercises
//   current: { exercise, sets, step }, // exercise being logged
//   restTimerStart,                    // ms timestamp or null
// }

import { STEPS } from '../constants/workout';

export const DRAFTS_STORAGE_KEY = 'workoutDrafts';
export const DEFAULT_WORKOUT_NAME = 'Untitled Workout';

// Pre-drafts single-draft storage (migrated on first read).
export const LEGACY_WORKOUT_KEY = 'inProgressWorkout';
export const LEGACY_EXERCISE_KEY = 'inProgressExercise';
export const LEGACY_REST_TIMER_KEY = 'workout_rest_timer_start';

export const makeId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const emptyCurrent = () => ({ exercise: null, sets: [], step: STEPS.SELECT_EXERCISE });

export function newDraft(id = makeId(), now = new Date()) {
  const ts = now.toISOString();
  return {
    id,
    createdAt: ts,
    updatedAt: ts,
    name: DEFAULT_WORKOUT_NAME,
    isCustomName: false,
    exercises: [],
    current: emptyCurrent(),
    restTimerStart: null,
  };
}

const safeParse = (raw) => {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
};

const readAll = () => {
  const data = safeParse(localStorage.getItem(DRAFTS_STORAGE_KEY));
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
};

const writeAll = (drafts) => {
  if (Object.keys(drafts).length === 0) localStorage.removeItem(DRAFTS_STORAGE_KEY);
  else localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
};

/** True when a draft has nothing worth resuming: no exercises, no sets, default name. */
export function isDraftEmpty(draft) {
  if (!draft) return true;
  const hasExercises = (draft.exercises || []).length > 0;
  const hasSets = (draft.current?.sets || []).length > 0;
  const hasCustomName = !!draft.isCustomName && (draft.name || '').trim() !== '' &&
    draft.name !== DEFAULT_WORKOUT_NAME;
  return !hasExercises && !hasSets && !hasCustomName;
}

/** Number of exercises in a draft, counting the in-progress one once it has sets. */
export function draftExerciseCount(draft) {
  const done = (draft?.exercises || []).length;
  return done + ((draft?.current?.sets || []).length > 0 ? 1 : 0);
}

/**
 * Move the old single-draft storage (inProgressWorkout / inProgressExercise /
 * workout_rest_timer_start) into one draft, then remove the old keys.
 * Returns the migrated draft, or null if there was nothing to migrate.
 */
export function migrateLegacyDraft(now = new Date()) {
  const rawWorkout = localStorage.getItem(LEGACY_WORKOUT_KEY);
  const rawExercise = localStorage.getItem(LEGACY_EXERCISE_KEY);
  const rawTimer = localStorage.getItem(LEGACY_REST_TIMER_KEY);
  if (rawWorkout == null && rawExercise == null && rawTimer == null) return null;

  localStorage.removeItem(LEGACY_WORKOUT_KEY);
  localStorage.removeItem(LEGACY_EXERCISE_KEY);
  localStorage.removeItem(LEGACY_REST_TIMER_KEY);

  const draft = newDraft(makeId(), now);
  const w = safeParse(rawWorkout);
  if (Array.isArray(w)) {
    draft.exercises = w;
  } else if (w && typeof w === 'object') {
    draft.exercises = Array.isArray(w.exercises) ? w.exercises : [];
    if (typeof w.name === 'string' && w.name) draft.name = w.name;
    draft.isCustomName = !!w.isCustomName;
  }
  draft.exercises = draft.exercises
    .filter(Boolean)
    .map((e) => (e.id == null ? { ...e, id: makeId() } : e));

  const ex = safeParse(rawExercise);
  if (ex && typeof ex === 'object') {
    draft.current = {
      exercise: ex.exercise || null,
      sets: (Array.isArray(ex.sets) ? ex.sets : [])
        .filter(Boolean)
        .map((s) => (s.id == null ? { ...s, id: makeId() } : s)),
      step: typeof ex.step === 'number' ? ex.step : STEPS.SELECT_EXERCISE,
    };
  }
  const t = parseInt(rawTimer, 10);
  draft.restTimerStart = Number.isNaN(t) ? null : t;

  if (isDraftEmpty(draft)) return null;
  writeAll({ ...readAll(), [draft.id]: draft });
  return draft;
}

const ensureMigrated = () => { migrateLegacyDraft(); };

/** All drafts, newest first (by start time). */
export function listDrafts() {
  ensureMigrated();
  return Object.values(readAll()).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function getDraft(id) {
  ensureMigrated();
  return readAll()[id] || null;
}

export function saveDraft(draft, now = new Date()) {
  const all = readAll();
  const saved = { ...draft, updatedAt: now.toISOString() };
  writeAll({ ...all, [draft.id]: saved });
  return saved;
}

export function deleteDraft(id) {
  const all = readAll();
  if (!(id in all)) return;
  delete all[id];
  writeAll(all);
}

/** Drop drafts with nothing worth resuming; returns the remaining drafts, newest first. */
export function pruneEmptyDrafts() {
  const drafts = listDrafts();
  const keep = drafts.filter((d) => !isDraftEmpty(d));
  if (keep.length !== drafts.length) {
    writeAll(Object.fromEntries(keep.map((d) => [d.id, d])));
  }
  return keep;
}

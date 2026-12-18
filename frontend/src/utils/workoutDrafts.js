// In-progress workouts ("drafts"), kept client-side in localStorage keyed by draft id.
//
// Draft shape:
// {
//   id, createdAt, updatedAt,          // ISO strings
//   name, isCustomName,                // workout name (auto-named unless custom)
//   exercises: [...],                  // completed exercises ({ superset_group } on superset members;
//                                      //  draft-only { last_logged: true } on the member logged last)
//   current: { exercise, sets, step, targetSets, returnIndex, returnEntry }, // exercise being logged
//            (targetSets from a template; returnIndex/returnEntry when a completed one was reopened:
//             returnEntry is its entry, or an array of the member entries for a reopened superset)
//            + { members: [{ exercise, sets, targetSets }], active, lastLogged } while it is a superset
//            (exercise/sets/targetSets then mirror the current member)
//   pick: { exercise, superset },      // picked in the selector, until the logger has opened it
//   restTimerStart,                    // ms timestamp or null
//   queue: [{ id, exercise, target_sets, superset_group? }], // exercises queued from a template, not
//                                      //  yet logged (items sharing superset_group = one superset)
//   templateName,                      // set when started from a template; also the default title
//   editing,                           // set when it edits a saved workout (utils/workoutEdit.js): not in progress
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
    queue: [],
  };
}

/**
 * New draft whose queue is pre-loaded from a workout template (API shape:
 * { exercises: [{ exercise: {id, name, ...}, order, target_sets, superset_group }] }), in template order.
 * Superset members keep their group.
 * Titled with the template name, counted as a custom name so auto-naming never replaces it.
 */
export function draftFromTemplate(template, id = makeId(), now = new Date()) {
  const items = [...(template?.exercises || [])]
    .filter((t) => t && t.exercise)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const templateName = (template?.name || '').trim() || null;
  return {
    ...newDraft(id, now),
    ...(templateName ? { name: templateName, isCustomName: true } : {}),
    templateName,
    queue: items.map((t) => ({
      id: makeId(),
      exercise: t.exercise,
      target_sets: t.target_sets,
      ...(t.superset_group != null ? { superset_group: t.superset_group } : {}),
    })),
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

// Fired on window after every same-tab write (the `storage` event only reaches other tabs).
export const DRAFTS_CHANGED_EVENT = 'workoutdrafts:change';

const writeAll = (drafts) => {
  if (Object.keys(drafts).length === 0) localStorage.removeItem(DRAFTS_STORAGE_KEY);
  else localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DRAFTS_CHANGED_EVENT));
};

/**
 * Drafts saved before template titles: still default-named → take the template name
 * (as a custom name). Anything else is returned unchanged.
 */
export function withTemplateTitle(draft) {
  if (!draft?.templateName || draft.isCustomName) return draft;
  if ((draft.name || DEFAULT_WORKOUT_NAME) !== DEFAULT_WORKOUT_NAME) return draft;
  return { ...draft, name: draft.templateName, isCustomName: true };
}

/** Sets logged so far on the draft's in-progress exercise (all members, for a superset). */
export function currentSetCount(current) {
  if (Array.isArray(current?.members) && current.members.length > 1) {
    return current.members.reduce((n, m) => n + (m?.sets || []).length, 0);
  }
  return (current?.sets || []).length;
}

/**
 * True when a draft has nothing worth resuming: no exercises, none open, no sets, no queue, and no
 * name of the user's own (the default or the template's name doesn't count). Edits of a saved workout always count:
 * one with everything removed is a change too.
 */
export function isDraftEmpty(draft) {
  if (!draft) return true;
  if (draft.editing) return false;
  const hasExercises = (draft.exercises || []).length > 0 || (draft.queue || []).length > 0;
  // a reopened entry (e.g. a cardio entry, which has no sets) is held only in `current`
  const hasCurrent = currentSetCount(draft.current) > 0 || draft.current?.returnEntry != null
    || draft.current?.exercise != null // open, also without sets yet
    || draft.pick != null;
  const hasCustomName = !!draft.isCustomName && (draft.name || '').trim() !== '' &&
    draft.name !== DEFAULT_WORKOUT_NAME && draft.name !== draft.templateName;
  return !hasExercises && !hasCurrent && !hasCustomName;
}

/**
 * Number of exercises in a draft: logged, open (each superset member, also without sets, and one
 * just picked) and queued. An open one that is still in the queue counts once.
 */
export function draftExerciseCount(draft) {
  const done = (draft?.exercises || []).length;
  const members = draft?.current?.members?.length > 1 ? draft.current.members : [draft?.current];
  const open = new Set([...members, draft?.pick].map((m) => m?.exercise?.id).filter((id) => id != null));
  const queued = (draft?.queue || []).filter((q) => !open.has(q.exercise?.id)).length;
  return done + queued + open.size;
}

/** Next unused superset group number among a draft's completed exercises. */
export function nextSupersetGroup(exercises, lastUsed = 0) {
  // never reuse a number (`lastUsed` = the draft's highest ever): an entry restored by Undo
  // keeps its old group and must not join a newer superset
  return (exercises || []).reduce((max, e) => Math.max(max, e?.superset_group || 0), lastUsed || 0) + 1;
}

/** Label for a draft card: its name, or the template it came from while still default-named. */
export function draftDisplayName(draft) {
  const name = (draft?.name || '').trim();
  if (name && name !== DEFAULT_WORKOUT_NAME) return name;
  return draft?.templateName || DEFAULT_WORKOUT_NAME;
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

/** Keep the exercise picked in the selector in its draft (a new one if it isn't stored) for the logger to open. */
export function savePick(id, pick) {
  saveDraft({ ...newDraft(id), ...getDraft(id), pick });
}

export function deleteDraft(id) {
  const all = readAll();
  if (!(id in all)) return;
  delete all[id];
  writeAll(all);
}

/**
 * The draft with its open exercise left: without sets it goes to the queue, and a reopened entry goes
 * back to its place. Logged sets stay in `current`. The same draft if there is nothing to move.
 */
export function withParkedExercise(draft) {
  const { current, exercises = [], queue = [] } = draft;
  const logged = currentSetCount(current) > 0;
  const reopened = [current?.returnEntry ?? []].flat();
  const members = current?.members?.length > 1 ? current.members : [current];
  const waiting = members.filter((m) =>
    m?.exercise && !m.sets?.length
    && !reopened.some((e) => e.exercise === m.exercise.id)
    && !queue.some((q) => q.exercise?.id === m.exercise.id));
  if (waiting.length === 0 && (logged || reopened.length === 0)) return draft;
  // members that wait together stay a superset
  const group = waiting.length > 1 ? { superset_group: nextSupersetGroup(queue) } : {};
  const at = current.returnIndex ?? exercises.length;
  return {
    ...draft,
    exercises: logged ? exercises : [...exercises.slice(0, at), ...reopened, ...exercises.slice(at)],
    queue: [...queue, ...waiting.map((m) => (
      { id: makeId(), exercise: m.exercise, target_sets: m.targetSets ?? null, ...group }
    ))],
    current: logged ? current : emptyCurrent(),
  };
}

/**
 * Before another exercise is added to a draft from outside the logger, which would replace an open
 * one without sets. The logger itself completes one with sets.
 */
export function parkOpenExercise(id) {
  const draft = getDraft(id);
  if (!draft) return;
  const parked = withParkedExercise(draft);
  if (parked !== draft) saveDraft(parked);
}

/** Drop drafts with nothing worth resuming; returns the workouts in progress, newest first. */
export function pruneEmptyDrafts() {
  const drafts = listDrafts();
  const keep = drafts.filter((d) => !isDraftEmpty(d));
  if (keep.length !== drafts.length) {
    writeAll(Object.fromEntries(keep.map((d) => [d.id, d])));
  }
  return keep.filter((d) => !d.editing);
}

/** The workout in progress to offer for resuming: the most recently updated non-empty one, or null. */
export function latestResumableDraft() {
  return sortByLastUpdated(listDrafts().filter((d) => !d.editing && !isDraftEmpty(d)))[0] || null;
}

/** Drafts ordered most recently updated first (the resume order). */
export function sortByLastUpdated(drafts) {
  const key = (d) => d.updatedAt || d.createdAt || '';
  return [...drafts].sort((a, b) => key(b).localeCompare(key(a)));
}

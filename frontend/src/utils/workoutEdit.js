// Editing a saved workout: a draft of its own (utils/workoutDrafts.js) that the logger opens like any other, with
//   editing: { workoutId, version, saved,    // the version it was made from, and what that one sends back unchanged
//              day, owner,                   // its Workout Day, and whose it is: no other user may see it
//              sent }                        // saves without a good answer so far (withSent)
// and on each entry that is already saved: row_id (the server's) and its Body Weight Used, which it keeps.
import { isCardioEntry } from "./cardio";
import { getDraft, newDraft, makeId, saveDraft, withParkedExercise } from "./workoutDrafts";
import { normalizeUnit } from "./weight";
import { withValidSupersetGroups } from "./workoutTemplate";

export const editDraftId = (workoutId) => `edit-${workoutId}`;

/** What a saved entry keeps when its sets are logged anew. */
export const savedRowOf = (entry) => (entry?.row_id == null ? {} : {
  row_id: entry.row_id,
  body_weight_used: entry.body_weight_used ?? null,
  body_weight_used_unit: entry.body_weight_used_unit ?? null,
});

const entryFromRow = (row) => ({
  id: makeId(),
  ...savedRowOf({ ...row, row_id: row.id }),
  exercise: row.exercise?.id ?? row.exercise,
  sets: row.sets,
  reps_per_set: row.reps_per_set,
  weights_per_set: row.weights_per_set,
  ...(isCardioEntry(row) ? {
    duration_sec: row.duration_sec,
    distance: row.distance ?? null,
    distance_unit: row.distance_unit ?? null,
  } : {
    weight_unit: normalizeUnit(row.weight_unit),
    ...(row.superset_group != null ? { superset_group: row.superset_group } : {}),
  }),
});

/** One entry as the API takes it, for a new workout and for a saved one. */
export const rowPayload = (e) => ({
  ...(e.row_id != null ? { id: e.row_id } : {}),
  exercise_id: e.exercise,
  ...(isCardioEntry(e) ? {
    // cardio entry: no sets, never in a superset
    duration_sec: e.duration_sec,
    distance: e.distance ?? null,
    distance_unit: e.distance != null ? e.distance_unit : null,
  } : {
    sets: e.sets,
    reps_per_set: e.reps_per_set,
    weights_per_set: e.weights_per_set,
    weight_unit: normalizeUnit(e.weight_unit),
    superset_group: e.superset_group ?? null,
  }),
});

/** The body of PUT /api/workouts/{id}/contents/. */
export const editContents = (draft, exercises = draft.exercises) => ({
  name: draft.name,
  version: draft.editing.version,
  performed_exercises: withValidSupersetGroups(exercises).map(rowPayload),
});

/** The workout (with its details) as a draft to edit. Its name is the user's own: never renamed by itself. */
export function draftFromWorkout(workout, now = new Date()) {
  const exercises = workout.performed_exercises.map(entryFromRow);
  const draft = {
    ...newDraft(editDraftId(workout.id), now),
    name: workout.name,
    isCustomName: true,
    exercises,
    lastSupersetGroup: Math.max(0, ...exercises.map((e) => e.superset_group || 0)),
    editing: { workoutId: workout.id, version: workout.version },
  };
  return { ...draft, editing: { ...draft.editing, saved: editContents(draft) } };
}

// The entries with the open exercise's sets (or superset's) back in their place.
const withOpenExercise = ({ current, exercises }) => {
  const members = current?.members?.length > 1 ? current.members : [current];
  const reopened = [current?.returnEntry ?? []].flat();
  const open = members.filter((m) => m?.sets?.length).map((m) => {
    const entry = reopened.find((e) => e.exercise === m.exercise.id);
    return {
      ...savedRowOf(entry),
      exercise: m.exercise.id,
      sets: m.sets.length,
      reps_per_set: m.sets.map((s) => s.reps),
      weights_per_set: m.sets.map((s) => s.weight),
      weight_unit: m.weightUnit,
      superset_group: entry?.superset_group ?? null,
    };
  });
  const at = current?.returnIndex ?? exercises.length;
  return [...exercises.slice(0, at), ...open, ...exercises.slice(at)];
};

/** Whether the draft has anything to save or go on with, also in an exercise still open. */
export function hasEditChanges(draft) {
  const parked = withParkedExercise(draft);
  if (draft.pick || parked.queue?.length) return true;
  return JSON.stringify(editContents(parked, withOpenExercise(parked))) !== JSON.stringify(draft.editing.saved);
}

// The user's id in the login token; a refreshed token has the same one.
const userIdOf = (token) => {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).user_id ?? token;
  } catch {
    return token;
  }
};

/** Whether this user may open the draft: one that edits a saved workout only opens for its owner. */
export const canOpenDraft = (draft, token) => !!draft && (!draft.editing || draft.editing.owner === userIdOf(token));

/** This user's edit of the workout, or null. */
export function getEditDraft(workoutId, token) {
  const draft = getDraft(editDraftId(workoutId));
  return canOpenDraft(draft, token) ? draft : null;
}

/** Start editing: stores the draft and returns it. */
export function startEdit(workout, token) {
  const draft = draftFromWorkout(workout);
  return saveDraft({ ...draft, editing: { ...draft.editing, day: workout.workout_day, owner: userIdOf(token) } });
}

/** The newest workout in the answer to a save that came too late (409), or null. */
export const newestVersionOf = (err) => (err?.response?.status === 409 && err.response.data?.workout) || null;

const withoutId = ({ id, distance, ...row }) => ({ ...row, distance: distance == null ? null : Number(distance) });
const keyOf = ({ name, performed_exercises: rows }) => JSON.stringify([name, rows.map(withoutId)]);

/** Whether the workout is exactly what these contents ask for. Row ids don't count: a save can renumber rows. */
export const hasContents = (workout, contents) => keyOf(editContents(draftFromWorkout(workout))) === keyOf(contents);

/** The draft, remembering that these entries are being sent: the answer can get lost although they were saved. */
export function withSent(draft, exercises) {
  const { name, performed_exercises } = editContents(draft, exercises);
  const sending = { name, performed_exercises, entryIds: exercises.map((e) => e.id) };
  const others = (draft.editing.sent || []).filter((s) => keyOf(s) !== keyOf(sending));
  return { ...draft, editing: { ...draft.editing, sent: [...others, sending] } };
}

/**
 * The draft going on from `workout`, if that is what one of the earlier saves (`sent`) asked for; else null.
 * Its entries get the workout's row ids by their place in that save; an entry that wasn't in it is a new row.
 */
export function continueFromSent(draft, workout, sent = draft.editing.sent || []) {
  const save = sent.find((s) => hasContents(workout, s));
  if (!save) return null;
  const now = draftFromWorkout(workout);
  const renumber = (entry) => {
    const { row_id, body_weight_used, body_weight_used_unit, ...rest } = entry;
    const at = save.performed_exercises.findIndex((row, i) => (
      (row_id != null && row.id === row_id) || save.entryIds?.[i] === entry.id)); // reopened entries only keep their row id
    return { ...rest, ...savedRowOf(now.exercises[at]) };
  };
  const reopened = draft.current?.returnEntry;
  return {
    ...draft,
    exercises: draft.exercises.map(renumber),
    ...(reopened ? {
      current: { ...draft.current, returnEntry: Array.isArray(reopened) ? reopened.map(renumber) : renumber(reopened) },
    } : {}),
    editing: { ...draft.editing, version: now.editing.version, saved: now.editing.saved, sent: [] },
  };
}

/** After a rename, which makes a new version: an edit under way goes on from that one, if only the name changed. */
export function renameEditDraft(workout) {
  const draft = getDraft(editDraftId(workout.id));
  if (!draft) return;
  const { name } = workout;
  const { saved, sent = [] } = draft.editing;
  const renamed = continueFromSent(draft, workout, [saved, ...sent].map((s) => ({ ...s, name })));
  if (renamed) saveDraft({ ...renamed, name });
}

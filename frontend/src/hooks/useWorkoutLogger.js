import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createWorkoutWithExercises } from "../api";
import { toDateKey } from "../utils/bodyWeight";
import { slidePage } from "../utils/pageMotion";
import { useExercises } from "../contexts/ExerciseContext";
import { lastTabNow, useNav } from "../contexts/NavigationContext";
import { toast } from "./use-toast";
import { useWorkouts } from "../contexts/WorkoutContext";
import {
  DEFAULT_WORKOUT_NAME,
  getDraft,
  newDraft,
  saveDraft,
  deleteDraft,
  isDraftEmpty,
  makeId,
  nextSupersetGroup,
  withParkedExercise,
  withTemplateTitle,
} from "../utils/workoutDrafts";
import { continueFromSent, editContents, hasEditChanges, newestVersionOf, savedRowOf, withSent } from "../utils/workoutEdit";
import { keptSince } from "../utils/keptPages";
import { withValidSupersetGroups } from "../utils/workoutTemplate";
import { isCardio, isCardioEntry } from "../utils/cardio";
import { normalizeUnit } from "../utils/weight";
import { STEPS } from "../constants/workout";
import { rowVolume } from "../utils/setLoad";

export const CARDIO_WORKOUT_NAME = "Cardio Workout";

// Completed-exercise entries for `data` (one exercise, or a superset's members in order).
// Two or more members share a new superset group (a reopened superset keeps its own, given on
// every member); a lone one is a plain exercise.
const toEntries = (data, draft) => {
  const list = (Array.isArray(data) ? data : [data]).filter(Boolean);
  const kept = list[0]?.superset_group ?? null;
  const sameGroup = kept != null && list.every((d) => d.superset_group === kept);
  // a single reopened member keeps its group
  const group = list.length > 1 && !sameGroup
    ? nextSupersetGroup(draft.exercises, draft.lastSupersetGroup)
    : kept;
  return list.map((d) => (isCardioEntry(d) ? {
    // a cardio entry: no sets, never in a superset
    id: makeId(),
    ...savedRowOf(d),
    exercise: d.exercise,
    sets: 0,
    reps_per_set: [],
    weights_per_set: [],
    duration_sec: d.duration_sec,
    distance: d.distance ?? null,
    distance_unit: d.distance != null ? d.distance_unit ?? null : null,
  } : {
    id: makeId(),
    ...savedRowOf(d),
    exercise: d.exercise,
    sets: d.sets,
    reps_per_set: d.reps_per_set,
    weights_per_set: d.weights_per_set,
    weight_unit: normalizeUnit(d.weight_unit),
    ...(group != null ? { superset_group: group } : {}),
    // draft-only: the superset member logged most recently (a reopened superset continues after it)
    ...(group != null && d.last_logged ? { last_logged: true } : {}),
  }));
};


// Volume in lb over every set (load definition: utils/setLoad.js).
const calculateExerciseVolume = (performedExercise) =>
  rowVolume(typeof performedExercise.exercise === 'object' ? performedExercise.exercise : null,
    { ...performedExercise, sets: null });

const calculateTotalVolume = (exercises) => {
  return (exercises || []).reduce((total, ex) => total + calculateExerciseVolume(ex), 0);
};

const MAX_DURATION_MS = 12 * 60 * 60 * 1000;

// Add this mapping object at the top of the file
const MUSCLE_GROUP_MAPPING = {
  'legs': 'leg',
  'shoulders': 'shoulder',
  'arms': 'arm',
  'chest': 'chest', // Some words stay the same
  'back': 'back',
  'core': 'core',
  // Add any other muscle groups that need mapping
};

// Helper function to get singular form of muscle group
const getSingularForm = (muscleGroup) => {
  return MUSCLE_GROUP_MAPPING[muscleGroup.toLowerCase()] || muscleGroup;
};

// Helper function to generate smart workout name: muscle groups of the strength exercises only;
// a workout of only cardio is "Cardio Workout".
export const generateWorkoutName = (workoutExercises, exerciseMap) => {
  // If no exercises, return default name
  if (!workoutExercises.length) return DEFAULT_WORKOUT_NAME;
  const cardio = (e) => isCardioEntry(e) || isCardio(exerciseMap[e.exercise]);
  const strength = workoutExercises.filter((e) => !cardio(e));
  if (!strength.length) return CARDIO_WORKOUT_NAME;

  // Count exercises by muscle group
  const muscleGroupCounts = strength.reduce((counts, exercise) => {
    const muscleGroup = exerciseMap[exercise.exercise]?.muscle_group;
    if (muscleGroup) {
      counts[muscleGroup] = (counts[muscleGroup] || 0) + 1;
    }
    return counts;
  }, {});

  // Sort muscle groups by count (descending)
  const sortedMuscleGroups = Object.entries(muscleGroupCounts)
    .sort(([, countA], [, countB]) => countB - countA)
    .map(([group]) => getSingularForm(group)); // Apply singular form here

  // Capitalize first letter of each muscle group
  const capitalize = (str) => str.charAt(0).toUpperCase() + str.slice(1);

  // Generate name based on number of muscle groups
  if (sortedMuscleGroups.length === 0) return DEFAULT_WORKOUT_NAME;
  if (sortedMuscleGroups.length === 1) {
    return `${capitalize(sortedMuscleGroups[0])} Workout`;
  }
  if (sortedMuscleGroups.length === 2) {
    return `${capitalize(sortedMuscleGroups[0])} and ${capitalize(sortedMuscleGroups[1])} Workout`;
  }
  // If more than 2 muscle groups, use the top 2 by exercise count
  return `${capitalize(sortedMuscleGroups[0])} and ${capitalize(sortedMuscleGroups[1])} Workout`;
};

const isOpen = (exercise, current) => current.step === STEPS.LOG_SETS
  && [current, ...(current.members || [])].some((m) => m.exercise?.id === exercise.id);

// Load a draft by id, or start a fresh one under that id (keeping the tab it was started from).
const loadDraft = (draftId) => {
  const saved = getDraft(draftId);
  return saved ? withTemplateTitle({ ...newDraft(draftId), ...saved }) : { ...newDraft(draftId), startTab: lastTabNow() };
};

// Saves under way, by draft id: the workout can be left and opened again before its save ends.
const savesUnderWay = new Map(); // id -> promise of { path, state } of the summary, or null after an edit

/**
 * State for one in-progress workout (draft), persisted to localStorage under its id.
 * Drafts with nothing worth resuming are not stored. After finish/cancel the draft is
 * deleted and further state changes are no longer written back.
 * With `editing` (utils/workoutEdit.js) it changes a saved workout; `leave` then goes back to that one,
 * and `leaveDeleted` to where that one was opened from.
 */
export const useWorkoutLogger = (draftId, { leave, leaveDeleted } = {}) => {
  const [draft, setDraft] = useState(() => loadDraft(draftId));
  // Set once the draft is finished/cancelled so later state changes don't re-save it.
  // Callers remount (key by draft id) to switch drafts.
  const closedRef = useRef(false);

  const { exerciseMap } = useExercises();
  const { upsertWorkout, replaceWorkout, showVersion, deleteWorkout } = useWorkouts();
  const editing = draft.editing ?? null;

  const [conflict, setConflict] = useState(null); // the newest version, when it was changed elsewhere
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(() => savesUnderWay.has(draftId));
  const nav = useNav();
  const mountedRef = useRef(true);
  useLayoutEffect(() => { // not useEffect: a page that is gone must be known at once
    mountedRef.current = true; // re-set: StrictMode runs cleanup + effect again on mount
    return () => { mountedRef.current = false; };
  }, []);

  /** Waits for the save: then to the summary (an edit: back to the workout), or the draft can be finished again. */
  const followSave = async () => {
    setError(null);
    setConflict(null);
    setSaving(true);
    try {
      const summary = await savesUnderWay.get(draftId);
      closedRef.current = true;
      if (!summary) {
        if (mountedRef.current) leave();
        return;
      }
      const { path, state } = summary;
      // Checked again when the slide starts: the user may have left meanwhile
      const open = () => { if (mountedRef.current) nav.replace(path, { state }); };
      if (mountedRef.current) slidePage("forward", open);
    } catch (err) {
      if (editing) setDraft(loadDraft(draftId)); // what was sent, also if the save began before this page was opened
      const newest = editing && newestVersionOf(err);
      if (newest) setConflict(newest);
      else setError(editing
        ? "Couldn’t save your changes. They’re kept — try again."
        : "Couldn’t save your workout. It’s kept as a draft — try again.");
      setSaving(false);
    }
  };
  useEffect(() => {
    if (savesUnderWay.has(draftId)) followSave(); // opened again while it is being saved
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the auto-generated name in sync with the exercises. The first sync after load is
  // silent; later renames caused by adding a new exercise (count above any seen so far) show a
  // toast. Renames from removals, reopen/Done round-trips and Undo restores stay silent (they
  // also mustn't replace the Undo toast — only one toast shows at a time).
  const maxCountRef = useRef(null);
  useEffect(() => {
    if (draft.isCustomName || Object.keys(exerciseMap).length === 0) return;
    const count = draft.exercises.length;
    const prevMax = maxCountRef.current;
    maxCountRef.current = Math.max(prevMax ?? count, count);
    const smartName = generateWorkoutName(draft.exercises, exerciseMap);
    if (smartName === draft.name) return;
    setDraft(prev => ({ ...prev, name: smartName }));
    if (prevMax !== null && count > prevMax && smartName !== DEFAULT_WORKOUT_NAME) {
      toast({ title: `Renamed to ${smartName}`, description: "Tap the title to change it.", duration: 2500 });
    }
  }, [draft.exercises, draft.name, exerciseMap, draft.isCustomName]);

  // Persist the draft, or drop it while there is nothing to resume (same rule as the Home cards)
  useEffect(() => {
    if (closedRef.current) return;
    if (draft.pick) return; // stored as it is until the pick is open, so a kill can't half-apply it
    if (isDraftEmpty(draft)) {
      deleteDraft(draft.id);
    } else {
      saveDraft(draft);
    }
  }, [draft]);

  const setWorkoutName = (name) => {
    setDraft(prev => ({ ...prev, name, isCustomName: true }));
  };

  // `exerciseData`: one exercise, or an array of superset members (in order).
  // `atIndex` (optional): put it back at that position (an exercise reopened from the list).
  const addExerciseToWorkout = (exerciseData, atIndex = null) => {
    setDraft(prev => {
      const entries = toEntries(exerciseData, prev);
      if (entries.length === 0) return prev;
      const lastSupersetGroup = Math.max(prev.lastSupersetGroup || 0, entries[0].superset_group || 0);
      // Logging a queued (template) exercise takes it off the queue (a reopened one already left it)
      let queue = prev.queue || [];
      if (atIndex == null) {
        // an exercise queued both alone and in a template superset: take the matching kind first
        const inGroup = entries.length > 1;
        entries.forEach((entry) => {
          const same = (q) => q.exercise?.id === entry.exercise;
          let qi = queue.findIndex(q => same(q) && (q.superset_group != null) === inGroup);
          if (qi === -1) qi = queue.findIndex(same);
          if (qi !== -1) queue = queue.filter((_, i) => i !== qi);
        });
      }
      const at = atIndex == null
        ? prev.exercises.length
        : Math.min(Math.max(atIndex, 0), prev.exercises.length);
      return {
        ...prev,
        exercises: [...prev.exercises.slice(0, at), ...entries, ...prev.exercises.slice(at)],
        queue,
        ...(lastSupersetGroup ? { lastSupersetGroup } : {}),
      };
    });
  };

  // Skip/remove a queued template exercise
  const removeQueuedAtIndex = (index) => {
    setDraft(prev => ({ ...prev, queue: (prev.queue || []).filter((_, i) => i !== index) }));
  };

  // Undo of a skip: put the queued item back where it was (no-op if it's already there).
  const insertQueuedAt = (item, index) => {
    setDraft(prev => {
      const queue = prev.queue || [];
      if (queue.some(q => q.id === item.id)) return prev;
      const at = Math.min(Math.max(index, 0), queue.length);
      return { ...prev, queue: [...queue.slice(0, at), item, ...queue.slice(at)] };
    });
  };

  const removeExerciseAtIndex = (index) => {
    setDraft(prev => ({ ...prev, exercises: prev.exercises.filter((_, i) => i !== index) }));
  };

  // Remove several completed exercises at once (a superset's members).
  const removeExercisesByIds = (ids) => {
    setDraft(prev => ({ ...prev, exercises: prev.exercises.filter(e => !ids.includes(e.id)) }));
  };

  // Undo of removing several: put them back, in order, starting at `index` (no-op if present).
  const insertExercisesAt = (entries, index) => {
    setDraft(prev => {
      if (prev.exercises.some(e => entries.some(x => x.id === e.id))) return prev;
      const at = Math.min(Math.max(index, 0), prev.exercises.length);
      return { ...prev, exercises: [...prev.exercises.slice(0, at), ...entries, ...prev.exercises.slice(at)] };
    });
  };

  // Undo of a removal: put the completed exercise back where it was (no-op if present).
  const insertExerciseAt = (entry, index) => {
    setDraft(prev => {
      if (prev.exercises.some(e => e.id === entry.id)) return prev;
      const at = Math.min(Math.max(index, 0), prev.exercises.length);
      return { ...prev, exercises: [...prev.exercises.slice(0, at), entry, ...prev.exercises.slice(at)] };
    });
  };

  const setCurrentExerciseState = useCallback((current) => {
    setDraft(({ pick, ...prev }) => (
      pick && !isOpen(pick.exercise, current) ? { ...prev, current, pick } : { ...prev, current }
    ));
  }, []);

  // Leave the open exercise without sets: it waits in the queue, a reopened entry goes back in place.
  const parkExercise = () => setDraft(withParkedExercise);

  const setRestTimerStart = useCallback((ts) => {
    setDraft(prev => ({ ...prev, restTimerStart: ts }));
  }, []);

  // Save the draft now, even while it counts as empty: the user is stepping out to another page and
  // must come back to it.
  const keepDraft = () => {
    if (!closedRef.current) saveDraft(draft);
  };

  const closeDraft = () => {
    closedRef.current = true;
    deleteDraft(draft.id);
  };

  // `pending`: an in-progress exercise (with sets) not yet completed, or an array of superset
  // members with sets; saved along with the rest, at `pendingIndex` if given (a reopened
  // completed exercise), else last.
  const handleFinishWorkout = async (pending = null, pendingIndex = null) => {
    if (savesUnderWay.has(draft.id)) return; // a double tap must not create the workout twice
    const save = saveWorkout(pending, pendingIndex);
    savesUnderWay.set(draft.id, save);
    const ended = () => savesUnderWay.delete(draft.id);
    save.then(ended, ended);
    await followSave();
  };

  // `exercises`: the draft's, with the one still open. If an earlier save did arrive and only its answer got lost,
  // the changes made since are sent on top of that one.
  const saveEdit = async (from, exercises) => {
    const since = keptSince();
    const sending = withSent(from, exercises);
    saveDraft(sending);
    setDraft(sending);
    try {
      await replaceWorkout(editing.workoutId, editContents(sending, exercises));
    } catch (err) {
      const newest = newestVersionOf(err);
      const next = newest && continueFromSent(sending, newest);
      if (!next || since !== keptSince()) throw err; // changed elsewhere, or logged out meanwhile
      await saveEdit(next, continueFromSent({ ...sending, exercises }, newest).exercises);
    }
  };

  const saveWorkout = async (pending, pendingIndex) => {
    const finishedAt = Date.now(); // duration ends at the tap, not after a slow save/retry
    try {
      let exercises = draft.exercises;
      if (pending) {
        const at = pendingIndex == null ? exercises.length : Math.min(Math.max(pendingIndex, 0), exercises.length);
        exercises = [...exercises.slice(0, at), ...toEntries(pending, draft), ...exercises.slice(at)];
      }
      if (editing) {
        await saveEdit(draft, exercises);
        closeDraft();
        return null;
      }
      const name = pending && !draft.isCustomName && Object.keys(exerciseMap).length > 0
        ? generateWorkoutName(exercises, exerciseMap)
        : draft.name;
      // a superset left with one member (others removed or reopened apart) saves it as plain
      exercises = withValidSupersetGroups(exercises);
      const totalVolume = Math.round(calculateTotalVolume(exercises));
      const savedAt = new Date();
      const created = await createWorkoutWithExercises(
        savedAt.toISOString(),
        exercises,
        name,
        totalVolume,
        toDateKey(savedAt)
      );
      // Optimistically upsert new workout into context (sorted, cached)
      upsertWorkout(created);
      closeDraft();
      const durationMs = finishedAt - new Date(draft.startedAt || draft.createdAt).getTime();
      return {
        path: `/workouts/${created.id}/summary`,
        state: {
          startTab: draft.startTab, // Done returns there
          // a draft left and resumed days later has no meaningful duration
          durationMs: Number.isFinite(durationMs) && durationMs <= MAX_DURATION_MS ? durationMs : null,
          reachedGoals: created.reached_goals,
        },
      };
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  // Changed elsewhere: give up the edit for the newest version
  const takeNewest = () => {
    showVersion(conflict);
    closeDraft();
    leave();
  };

  // An edit that removed everything
  const deleteEditedWorkout = async () => {
    setError(null);
    setSaving(true);
    try {
      await deleteWorkout(editing.workoutId);
      closeDraft();
      toast({ title: "Workout deleted", variant: "success", duration: 2000 });
      if (mountedRef.current) leaveDeleted();
    } catch {
      setError("Couldn’t delete the workout. Try again.");
      setSaving(false);
    }
  };

  // Cancel: delete only this draft
  const clearWorkout = () => {
    closeDraft();
  };

  return {
    draftId: draft.id,
    editing,
    hasChanges: !!editing && hasEditChanges(draft),
    conflict,
    takeNewest,
    deleteEditedWorkout,
    draftCreatedAt: draft.createdAt,
    startedAt: draft.startedAt || draft.createdAt,
    workoutExercises: draft.exercises,
    workoutName: draft.name,
    templateName: draft.templateName || null,
    setWorkoutName,
    initialCurrentExercise: draft.current,
    pick: draft.pick,
    setCurrentExerciseState,
    parkExercise,
    restTimerStart: draft.restTimerStart,
    setRestTimerStart,
    error,
    addExerciseToWorkout,
    removeExerciseAtIndex,
    removeExercisesByIds,
    insertExercisesAt,
    insertExerciseAt,
    queue: draft.queue || [],
    removeQueuedAtIndex,
    insertQueuedAt,
    handleFinishWorkout,
    clearWorkout,
    keepDraft,
    isSaving: saving,
  };
};

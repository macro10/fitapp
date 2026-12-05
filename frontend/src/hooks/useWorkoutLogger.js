import { useState, useEffect, useRef, useCallback } from 'react';
import { createWorkoutWithExercises } from "../api";
import { useNavigate } from "react-router-dom";
import { useExercises } from "../contexts/ExerciseContext";
import { useWorkouts } from "../contexts/WorkoutContext";
import {
  DEFAULT_WORKOUT_NAME,
  getDraft,
  newDraft,
  saveDraft,
  deleteDraft,
  isDraftEmpty,
  makeId,
} from "../utils/workoutDrafts";

// Volume helpers (mirrors WorkoutListPage.jsx)
const calculateExerciseVolume = (performedExercise) => {
  return (performedExercise.reps_per_set || []).reduce((total, reps, index) => {
    const weight = (performedExercise.weights_per_set || [])[index] || 0;
    return total + (reps || 0) * weight;
  }, 0);
};

const calculateTotalVolume = (exercises) => {
  return (exercises || []).reduce((total, ex) => total + calculateExerciseVolume(ex), 0);
};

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

// Helper function to generate smart workout name
const generateWorkoutName = (workoutExercises, exerciseMap) => {
  // If no exercises, return default name
  if (!workoutExercises.length) return DEFAULT_WORKOUT_NAME;

  // Count exercises by muscle group
  const muscleGroupCounts = workoutExercises.reduce((counts, exercise) => {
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

// Load a draft by id, or start a fresh one under that id.
const loadDraft = (draftId) => {
  const saved = getDraft(draftId);
  return saved ? { ...newDraft(draftId), ...saved } : newDraft(draftId);
};

/**
 * State for one in-progress workout (draft), persisted to localStorage under its id.
 * Drafts with nothing worth resuming are not stored. After finish/cancel the draft is
 * deleted and further state changes are no longer written back.
 */
export const useWorkoutLogger = (draftId) => {
  const [draft, setDraft] = useState(() => loadDraft(draftId));
  // Set once the draft is finished/cancelled so later state changes don't re-save it.
  // Callers remount (key by draft id) to switch drafts.
  const closedRef = useRef(false);

  const { exerciseMap } = useExercises();
  const { upsertWorkout } = useWorkouts();

  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  // Keep the auto-generated name in sync with the exercises
  useEffect(() => {
    if (!draft.isCustomName && Object.keys(exerciseMap).length > 0) {
      const smartName = generateWorkoutName(draft.exercises, exerciseMap);
      if (smartName !== draft.name) {
        setDraft(prev => ({ ...prev, name: smartName }));
      }
    }
  }, [draft.exercises, draft.name, exerciseMap, draft.isCustomName]);

  // Persist the draft, or drop it while there is nothing to resume (same rule as the Home cards)
  useEffect(() => {
    if (closedRef.current) return;
    if (isDraftEmpty(draft)) {
      deleteDraft(draft.id);
    } else {
      saveDraft(draft);
    }
  }, [draft]);

  const setWorkoutName = (name) => {
    setDraft(prev => ({ ...prev, name, isCustomName: true }));
  };

  const addExerciseToWorkout = (exerciseData) => {
    const formattedExercise = {
      id: makeId(),
      exercise: exerciseData.exercise,
      sets: exerciseData.sets,
      reps_per_set: exerciseData.reps_per_set,
      weights_per_set: exerciseData.weights_per_set,
    };
    setDraft(prev => {
      // Logging a queued (template) exercise takes it off the queue
      const queue = prev.queue || [];
      const qi = queue.findIndex(q => q.exercise?.id === exerciseData.exercise);
      return {
        ...prev,
        exercises: [...prev.exercises, formattedExercise],
        queue: qi === -1 ? queue : queue.filter((_, i) => i !== qi),
      };
    });
  };

  // Skip/remove a queued template exercise
  const removeQueuedAtIndex = (index) => {
    setDraft(prev => ({ ...prev, queue: (prev.queue || []).filter((_, i) => i !== index) }));
  };

  const removeExerciseAtIndex = (index) => {
    setDraft(prev => ({ ...prev, exercises: prev.exercises.filter((_, i) => i !== index) }));
  };

  const setCurrentExerciseState = useCallback((current) => {
    setDraft(prev => ({ ...prev, current }));
  }, []);

  const setRestTimerStart = useCallback((ts) => {
    setDraft(prev => ({ ...prev, restTimerStart: ts }));
  }, []);

  const closeDraft = () => {
    closedRef.current = true;
    deleteDraft(draft.id);
  };

  // `pending`: an in-progress exercise (with sets) not yet completed; saved along with the rest.
  const handleFinishWorkout = async (pending = null) => {
    try {
      setSaving(true);
      const exercises = pending
        ? [...draft.exercises, { id: makeId(), ...pending }]
        : draft.exercises;
      const name = pending && !draft.isCustomName && Object.keys(exerciseMap).length > 0
        ? generateWorkoutName(exercises, exerciseMap)
        : draft.name;
      const totalVolume = Math.round(calculateTotalVolume(exercises));
      const created = await createWorkoutWithExercises(
        new Date().toISOString(),
        exercises,
        name,
        totalVolume
      );
      // Optimistically upsert new workout into context (sorted, cached)
      upsertWorkout(created);
      closeDraft();
      navigate("/");
    } catch (err) {
      setError("Failed to save workout. Please try again.");
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  // Cancel: delete only this draft
  const clearWorkout = () => {
    closeDraft();
  };

  return {
    draftId: draft.id,
    draftCreatedAt: draft.createdAt,
    workoutExercises: draft.exercises,
    workoutName: draft.name,
    setWorkoutName,
    initialCurrentExercise: draft.current,
    setCurrentExerciseState,
    restTimerStart: draft.restTimerStart,
    setRestTimerStart,
    error,
    addExerciseToWorkout,
    removeExerciseAtIndex,
    queue: draft.queue || [],
    removeQueuedAtIndex,
    handleFinishWorkout,
    clearWorkout,
    isSaving: saving,
  };
};

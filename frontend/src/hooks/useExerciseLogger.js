import { useState, useEffect, useRef, useCallback } from 'react';
import { STEPS } from '../constants/workout';
import { makeId } from '../utils/workoutDrafts';

// Drafts saved before the merged exercise screen may sit on the old Review step.
const normalizeStep = (step) => (step === STEPS.REVIEW ? STEPS.LOG_SETS : step);

/**
 * State for the exercise currently being logged within a draft.
 * Seeded from `initial` (the draft's saved `current`); every change is reported via
 * `onChange({ exercise, sets, step, targetSets })` so the draft owner can persist it.
 * `step` is LOG_SETS while the exercise screen is open; SELECT_EXERCISE with an exercise
 * and sets means the user stepped back to the workout and the exercise is still in progress.
 */
export const useExerciseLogger = (initial, onChange) => {
  const [currentExercise, setCurrentExercise] = useState(initial?.exercise ?? null);
  const [sets, setSets] = useState(() =>
    (initial?.sets || []).map(s => (s && s.id == null ? { ...s, id: makeId() } : s))
  );
  const [step, setStep] = useState(() => normalizeStep(initial?.step ?? STEPS.SELECT_EXERCISE));
  const [targetSets, setTargetSets] = useState(initial?.targetSets ?? null);

  const exerciseIdRef = useRef(currentExercise?.id);
  exerciseIdRef.current = currentExercise?.id;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (onChangeRef.current) onChangeRef.current({ exercise: currentExercise, sets, step, targetSets });
  }, [currentExercise, sets, step, targetSets]);

  const handleExerciseSelect = useCallback((exercise, target = null) => {
    setCurrentExercise(exercise);
    setTargetSets(target ?? null);
    setStep(STEPS.LOG_SETS);
  }, []);

  const handleSetComplete = (setData) => {
    setSets(prevSets => [...prevSets, { ...setData, id: makeId() }]);
  };

  // Replace the reps/weight of the set with id `id`, keeping its id and position.
  const updateSet = (id, setData) => {
    setSets(prev => prev.map(s => (s.id === id ? { ...s, ...setData } : s)));
  };

  const removeSetAtIndex = (index) => {
    setSets(prev => prev.filter((_, i) => i !== index));
  };

  // Put a removed set back at its old position (clamped if the list has shrunk since).
  // `exerciseId` (optional) is the exercise it was removed from; ignored if that's no longer current.
  const insertSetAt = (set, index, exerciseId) => {
    if (exerciseId !== undefined && exerciseId !== exerciseIdRef.current) return;
    setSets(prev => {
      if (prev.some(s => s.id === set.id)) return prev;
      const at = Math.min(Math.max(index, 0), prev.length);
      return [...prev.slice(0, at), set, ...prev.slice(at)];
    });
  };

  const resetExerciseState = useCallback(() => {
    setCurrentExercise(null);
    setSets([]);
    setTargetSets(null);
    setStep(STEPS.SELECT_EXERCISE);
  }, []);

  return {
    currentExercise,
    sets,
    step,
    targetSets,
    handleExerciseSelect,
    handleSetComplete,
    updateSet,
    removeSetAtIndex,
    insertSetAt,
    resetExerciseState,
    setStep,
  };
};

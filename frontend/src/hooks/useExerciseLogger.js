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
  // Set when a completed exercise was reopened: its position in the workout list.
  const [returnIndex, setReturnIndex] = useState(initial?.returnIndex ?? null);
  // The completed entry as it was before reopening (restorable if all its sets are deleted).
  const [returnEntry, setReturnEntry] = useState(initial?.returnEntry ?? null);

  const exerciseIdRef = useRef(currentExercise?.id);
  exerciseIdRef.current = currentExercise?.id;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (onChangeRef.current) onChangeRef.current({ exercise: currentExercise, sets, step, targetSets, returnIndex, returnEntry });
  }, [currentExercise, sets, step, targetSets, returnIndex, returnEntry]);

  // `opts.sets` seeds already-logged sets, `opts.returnIndex` records the list position and
  // `opts.returnEntry` the original entry (all used when reopening a completed exercise).
  const handleExerciseSelect = useCallback((exercise, target = null, opts = {}) => {
    setCurrentExercise(exercise);
    setTargetSets(target ?? null);
    setSets((opts.sets || []).map(s => (s.id == null ? { ...s, id: makeId() } : s)));
    setReturnIndex(opts.returnIndex ?? null);
    setReturnEntry(opts.returnEntry ?? null);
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
    setReturnIndex(null);
    setReturnEntry(null);
    setStep(STEPS.SELECT_EXERCISE);
  }, []);

  // Keep a reopened exercise's list position in step with removals/restores of other rows.
  const adjustReturnIndex = useCallback((fn) => {
    setReturnIndex(prev => (prev == null ? prev : fn(prev)));
  }, []);

  return {
    currentExercise,
    sets,
    step,
    targetSets,
    returnIndex,
    returnEntry,
    adjustReturnIndex,
    handleExerciseSelect,
    handleSetComplete,
    updateSet,
    removeSetAtIndex,
    insertSetAt,
    resetExerciseState,
    setStep,
  };
};

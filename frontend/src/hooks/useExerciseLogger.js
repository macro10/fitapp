import { useState, useEffect, useRef } from 'react';
import { STEPS } from '../constants/workout';
import { makeId } from '../utils/workoutDrafts';

/**
 * State for the exercise currently being logged within a draft.
 * Seeded from `initial` (the draft's saved `current`); every change is reported via
 * `onChange({ exercise, sets, step })` so the draft owner can persist it.
 */
export const useExerciseLogger = (initial, onChange) => {
  const [currentExercise, setCurrentExercise] = useState(initial?.exercise ?? null);
  const [sets, setSets] = useState(() =>
    (initial?.sets || []).map(s => (s && s.id == null ? { ...s, id: makeId() } : s))
  );
  const [step, setStep] = useState(initial?.step ?? STEPS.SELECT_EXERCISE);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (onChangeRef.current) onChangeRef.current({ exercise: currentExercise, sets, step });
  }, [currentExercise, sets, step]);

  const handleExerciseSelect = (exercise) => {
    setCurrentExercise(exercise);
    setStep(STEPS.LOG_SETS);
  };

  const handleSetComplete = (setData) => {
    setSets(prevSets => [...prevSets, { ...setData, id: makeId() }]);
  };

  const removeSetAtIndex = (index) => {
    setSets(prev => prev.filter((_, i) => i !== index));
  };

  const resetExerciseState = () => {
    setCurrentExercise(null);
    setSets([]);
    setStep(STEPS.SELECT_EXERCISE);
  };

  const getHeaderTitle = () => {
    if (!currentExercise) return "Log Exercises";
    if (step === STEPS.LOG_SETS) return "Log Sets";
    if (step === STEPS.REVIEW) return "Review Exercise";
    return "Log Workout";
  };

  return {
    currentExercise,
    sets,
    step,
    handleExerciseSelect,
    handleSetComplete,
    removeSetAtIndex,
    resetExerciseState,
    setStep,
    getHeaderTitle
  };
};

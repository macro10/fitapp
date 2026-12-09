import { useState, useEffect } from 'react';
import { useWorkouts } from '../contexts/WorkoutContext';
import { convertWeight, normalizeUnit } from '../utils/weight';
import { defaultStep, defaultWeight, snapWeight } from '../utils/setEntry';

const enteredIn = ({ maxWeight, maxEntered }, unit) => {
  const to = normalizeUnit(unit);
  if (maxEntered && maxEntered.unit === to) return Number(maxEntered.weight) || 0;
  return snapWeight(convertWeight(maxWeight, 'lb', to), defaultStep(to), to) ?? 0;
};

const useExerciseHistory = () => {
  const { workouts } = useWorkouts();
  const [exerciseHistory, setExerciseHistory] = useState({});

  useEffect(() => {
    const history = {};
    (workouts || []).forEach(workout => {
      (workout.performed_exercises || []).forEach(performedExercise => {
        const exerciseId = performedExercise.exercise.id;
        if (!history[exerciseId]) {
          history[exerciseId] = {
            maxWeight: 0,
            maxReps: 0,
            lastWeight: 0,
            lastReps: 0
          };
        }
        const maxWeightIndex = performedExercise.weights_per_set.reduce((maxIdx, weight, idx) => {
          return weight > performedExercise.weights_per_set[maxIdx] ? idx : maxIdx;
        }, 0);

        // compared in lb (rows are stored in their own unit; missing = lb)
        const from = normalizeUnit(performedExercise.weight_unit);
        const weight = convertWeight(performedExercise.weights_per_set[maxWeightIndex] ?? 0, from, 'lb') || 0;
        const reps = performedExercise.reps_per_set[maxWeightIndex];

        if (weight > history[exerciseId].maxWeight) {
          history[exerciseId].maxWeight = weight;
          history[exerciseId].maxReps = reps;
          history[exerciseId].maxEntered = { weight: performedExercise.weights_per_set[maxWeightIndex], unit: from };
        }

        const lastSetIndex = performedExercise.weights_per_set.length - 1;
        history[exerciseId].lastWeight = performedExercise.weights_per_set[lastSetIndex];
        history[exerciseId].lastReps = performedExercise.reps_per_set[lastSetIndex];
      });
    });
    setExerciseHistory(history);
  }, [workouts]);

  // Weight in `unit`: as entered when logged in `unit`, else converted and snapped to the
  // unit's default step (135 lb → 60 kg); the caller snaps it to the wheel.
  const getExerciseDefaults = (exerciseId, unit = 'lb') => {
    const numericId = typeof exerciseId === 'string' ? parseInt(exerciseId, 10) : exerciseId;
    const defaults = exerciseHistory[numericId];
    if (!defaults) {
      return { defaultReps: "10", defaultWeight: String(defaultWeight(unit)) };
    }
    return {
      defaultReps: defaults.maxReps.toString(),
      defaultWeight: String(enteredIn(defaults, unit))
    };
  };

  return {
    getExerciseDefaults,
  };
};

export default useExerciseHistory;
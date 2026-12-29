// The muscle groups that have an Area page (/areas/:group), and what leads to it from an exercise.
import { isCardio } from "./cardio";

export const AREA_GROUPS = ["chest", "back", "shoulders", "arms", "legs", "core"];

/** The row from a lift's page back to its area: "All chest lifts". */
export const allLiftsLabel = (group) => `All ${group} lifts`;

/** The Area an exercise belongs to: its muscle group when it is a strength exercise with one; null otherwise. */
export function areaOfExercise(exercise) {
  if (!exercise || isCardio(exercise)) return null;
  return AREA_GROUPS.includes(exercise.muscle_group) ? exercise.muscle_group : null;
}

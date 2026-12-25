// The areas a workout trained, as link chips to their Area pages (workout view, finish summary; never on a friend's
// workout: areas are private analytics). An area = the muscle group of a strength exercise with logged sets.
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";
import { AREA_GROUPS } from "../../utils/areaVerdict";
import { isCardio } from "../../utils/cardio";
import { performedExerciseInfo } from "../../utils/workoutDetail";
import { pressSelfClass } from "../ui/link-card";

/** The distinct muscle groups of the workout's strength exercises, in area order. */
export function trainedAreas(workout, exerciseMap) {
  const trained = new Set();
  (workout?.performed_exercises || []).forEach((performed) => {
    const exercise = performedExerciseInfo(performed, exerciseMap);
    if (exercise && !isCardio(exercise) && performed.sets > 0) trained.add(exercise.muscle_group);
  });
  return AREA_GROUPS.filter((group) => trained.has(group));
}

export function AreaChips({ workout, exerciseMap, className }) {
  const areas = trainedAreas(workout, exerciseMap);
  if (!areas.length) return null;
  return (
    <ul aria-label="Areas trained" className={cn("flex flex-wrap gap-2", className)}>
      {areas.map((group) => {
        const label = `${group.charAt(0).toUpperCase()}${group.slice(1)}`;
        return (
          <li key={group}>
            <Link
              to={`/areas/${group}`}
              data-tap="link"
              aria-label={`${label} area`}
              className={cn(
                "inline-flex min-h-[44px] items-center rounded-full border bg-card px-4 text-sm font-medium text-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                pressSelfClass
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

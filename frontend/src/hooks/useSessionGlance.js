import { getWorkoutGlance } from "../api";
import { toDateKey } from "../utils/bodyWeight";
import { useKeptData } from "./useKeptData";

/**
 * The Session Glance of a workout: { glance, status: 'loading' | 'ready' | 'failed' }. The last answer shows at once
 * and is refreshed quietly on open (so an edited workout catches up). `when`: asks only once it is truthy.
 */
export default function useSessionGlance(id, when = true) {
  const { data, status } = useKeptData(`glance:${id}`, () => getWorkoutGlance(id, toDateKey()), { when });
  return { glance: data, status: status === "error" ? "failed" : status };
}

import { getWeeklyFrequencyAnalytics } from "../api";
import { daysBefore, toDateKey } from "../utils/bodyWeight";
import { weekStart } from "../utils/workoutWeeks";
import { useKeptData } from "./useKeptData";

const MAX_WEEKS = 26;

const fetchWeeks = async () => {
  const start = daysBefore(toDateKey(weekStart(new Date())), (MAX_WEEKS - 1) * 7);
  return (await getWeeklyFrequencyAnalytics(start, toDateKey())).weekly_frequency;
};

/** The last 26 weeks of days trained (oldest first, this week last), kept under "consistency". */
export function useConsistencyWeeks(options) {
  return useKeptData("consistency", fetchWeeks, options);
}

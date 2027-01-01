import { getFeedWorkout } from "../api";
import { friendWorkoutKey } from "../utils/keptFriends";
import { useKeptData } from "./useKeptData";

/** The workout, or null when it isn't there (any more) for the viewer. */
async function loadWorkout(id) {
  if (Number.isNaN(id)) return null;
  try {
    return await getFeedWorkout(id);
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

/** An own or a friend's whole workout, with everyone who reacted: as useKeptData. */
export const useFriendWorkout = (id) => useKeptData(friendWorkoutKey(id), () => loadWorkout(id));

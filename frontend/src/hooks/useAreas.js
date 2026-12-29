import { getMuscleBalance, saveSetGoal } from "../api";
import { toDateKey } from "../utils/bodyWeight";
import { dropKept, getKept, keptSince, setKept } from "../utils/keptPages";
import { areaKey } from "../utils/keptWorkouts";
import { withLevel } from "../utils/setGoals";
import { useKeptData, useKeptState } from "./useKeptData";

const BALANCE = "muscle-balance"; // only what the server answered; picks not saved yet are laid over it when shown
const SAVES = "set-goal-saves"; // kept, so a save that fails after leaving the page still shows; gone on logout
const NO_SAVES = { waiting: {}, failed: null }; // waiting: group -> { level }, its newest pick without an answer

let queue = { since: null, last: Promise.resolve() }; // of one login: a new user does not wait for the last one's

const changeSaves = (change) => setKept(SAVES, (now = NO_SAVES) => ({ ...now, ...change(now) }));

async function send(group, pick, since) {
  const loggedOut = () => keptSince() !== since;
  if (loggedOut()) return;
  let answer;
  let failed = null;
  try {
    answer = await saveSetGoal(group, pick.level, toDateKey());
  } catch {
    failed = { group, level: pick.level };
  }
  if (loggedOut()) return;
  if (!failed) {
    setKept(BALANCE, answer);
    dropKept(areaKey(group)); // its Area page would first show the old goal
  }
  if (getKept(SAVES).waiting[group] !== pick) return; // a newer pick is on its way
  changeSaves((now) => {
    const waiting = { ...now.waiting };
    delete waiting[group];
    return { waiting, failed: failed ?? now.failed };
  });
}

/** Whether a new Set Goal of the group still waits for the server's answer. */
export function useGoalSaving(group) {
  const [{ waiting }] = useKeptState(SAVES, NO_SAVES);
  return Boolean(waiting[group]);
}

/**
 * The muscle groups against their Set Goals. `saveLevel(group, level)` shows at once; when saving fails the last
 * saved level comes back and `failed` is { group, level }, to try again. Saves go one after the other, so the last tap wins.
 */
export function useAreas() {
  const { data: answered, status, reload } = useKeptData(BALANCE, () => getMuscleBalance(toDateKey()), {
    refreshOnVisible: true, // a page reopened on another day must show that day's week
  });
  const [{ waiting, failed }] = useKeptState(SAVES, NO_SAVES);
  const data = answered && Object.entries(waiting).reduce((shown, [group, { level }]) => withLevel(shown, group, level), answered);

  const saveLevel = (group, level) => {
    const { level: old, suggested } = data.groups.find((g) => g.muscle_group === group);
    const same = level === old && !suggested;
    const pick = { level };
    changeSaves((now) => ({ failed: null, waiting: same ? now.waiting : { ...now.waiting, [group]: pick } }));
    if (same) return;
    const since = keptSince();
    if (queue.since !== since) queue = { since, last: Promise.resolve() };
    queue.last = queue.last.then(() => send(group, pick, since));
  };

  return { data, status, reload, failed, saveLevel };
}

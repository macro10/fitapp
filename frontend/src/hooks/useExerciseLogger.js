import { useState, useEffect, useRef, useCallback } from 'react';
import { STEPS } from '../constants/workout';
import { makeId } from '../utils/workoutDrafts';

// Drafts saved before the merged exercise screen may sit on the old Review step.
const normalizeStep = (step) => (step === STEPS.REVIEW ? STEPS.LOG_SETS : step);

const withSetIds = (sets) =>
  (sets || []).filter(Boolean).map(s => (s.id == null ? { ...s, id: makeId() } : s));

const member = (exercise, sets = [], targetSets = null) =>
  ({ exercise, sets: withSetIds(sets), targetSets: targetSets ?? null });

// Members from a saved `current`: a superset's `members`, else its single exercise
// (drafts from before supersets only have the latter).
const initialMembers = (initial) => {
  if (Array.isArray(initial?.members) && initial.members.length > 1) {
    return initial.members
      .filter(m => m && m.exercise)
      .map(m => member(m.exercise, m.sets, m.targetSets));
  }
  return initial?.exercise ? [member(initial.exercise, initial.sets, initial.targetSets)] : [];
};

const clampIndex = (i, n) => (Number.isInteger(i) && i >= 0 && i < n ? i : 0);

/**
 * State for the exercise currently being logged within a draft: one member, or several
 * when it is a superset (members rotate in the order they were added).
 * Seeded from `initial` (the draft's saved `current`); every change is reported via
 * `onChange({ exercise, sets, step, targetSets, returnIndex, returnEntry[, members, active, lastLogged] })`
 * so the draft owner can persist it. `exercise`/`sets`/`targetSets` are the current member's.
 * `step` is LOG_SETS while the exercise screen is open; SELECT_EXERCISE with an exercise
 * and sets means the user stepped back to the workout and the exercise is still in progress.
 */
export const useExerciseLogger = (initial, onChange) => {
  const [members, setMembers] = useState(() => initialMembers(initial));
  const [active, setActive] = useState(() => clampIndex(initial?.active, initialMembers(initial).length));
  // Exercise id of the member whose set was logged most recently (the rotation continues after it).
  const [lastLogged, setLastLogged] = useState(initial?.lastLogged ?? null);
  const [step, setStep] = useState(() => normalizeStep(initial?.step ?? STEPS.SELECT_EXERCISE));
  // Set when a completed exercise was reopened: its position in the workout list.
  const [returnIndex, setReturnIndex] = useState(initial?.returnIndex ?? null);
  // The completed entry as it was before reopening (restorable if all its sets are deleted).
  const [returnEntry, setReturnEntry] = useState(initial?.returnEntry ?? null);

  const current = members[active] ?? null;
  const currentExercise = current?.exercise ?? null;
  const sets = current?.sets ?? [];
  const targetSets = current?.targetSets ?? null;
  const isSuperset = members.length > 1;

  const activeRef = useRef(active);
  activeRef.current = active;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!onChangeRef.current) return;
    const cur = members[active];
    onChangeRef.current({
      exercise: cur?.exercise ?? null,
      sets: cur?.sets ?? [],
      step,
      targetSets: cur?.targetSets ?? null,
      returnIndex,
      returnEntry,
      // lastLogged survives a lone exercise too: a partner added later continues the round after it
      ...(members.length > 1 ? { members, active } : {}),
      ...(lastLogged != null ? { lastLogged } : {}),
    });
  }, [members, active, lastLogged, step, returnIndex, returnEntry]);

  // `opts.sets` seeds already-logged sets, `opts.returnIndex` records the list position and
  // `opts.returnEntry` the original entry (all used when reopening a completed exercise).
  const handleExerciseSelect = useCallback((exercise, target = null, opts = {}) => {
    setMembers([member(exercise, opts.sets, target)]);
    setActive(0);
    setLastLogged(null);
    setReturnIndex(opts.returnIndex ?? null);
    setReturnEntry(opts.returnEntry ?? null);
    setStep(STEPS.LOG_SETS);
  }, []);

  // Reopen a completed superset: `list` is its members in order ([{ exercise, sets }]).
  // The round continues after `opts.lastLogged` (an exercise id), else after the last member
  // with the most sets. `opts.returnIndex`/`opts.returnEntry` as for handleExerciseSelect.
  const openSuperset = useCallback((list, opts = {}) => {
    const next = list.map(m => member(m.exercise, m.sets));
    let lastIdx = next.findIndex(m => m.exercise?.id === opts.lastLogged);
    if (lastIdx === -1) {
      const most = Math.max(...next.map(m => m.sets.length));
      next.forEach((m, i) => { if (m.sets.length === most) lastIdx = i; });
    }
    setMembers(next);
    setActive(next.length ? (lastIdx + 1) % next.length : 0);
    setLastLogged(next[lastIdx]?.exercise?.id ?? null);
    setReturnIndex(opts.returnIndex ?? null);
    setReturnEntry(opts.returnEntry ?? null);
    setStep(STEPS.LOG_SETS);
  }, []);

  // Add a superset member (ignored if already in it). It becomes current when it is next in
  // the round: right after the member logged most recently. Before any set, the current stays.
  const addMember = (exercise, target = null) => {
    if (members.length === 0 || members.some(m => m.exercise?.id === exercise.id)) return;
    const next = [...members, member(exercise, [], target)];
    setMembers(next);
    // no record of the last log (e.g. a reopened exercise): its sets count as the last logged
    const lastIdx = lastLogged != null
      ? members.findIndex(m => m.exercise?.id === lastLogged)
      : (members[active]?.sets.length > 0 ? active : -1);
    if (lastIdx !== -1) setActive((lastIdx + 1) % next.length);
    setStep(STEPS.LOG_SETS);
  };

  const updateActive = (fn) => {
    setMembers(prev => prev.map((m, i) => (i === activeRef.current ? { ...m, sets: fn(m.sets) } : m)));
  };

  // Log a set on the current member; in a superset, move on to the next member (wrapping).
  const handleSetComplete = (setData) => {
    const at = activeRef.current;
    const n = members.length;
    setMembers(prev => prev.map((m, i) => (i === at ? { ...m, sets: [...m.sets, { ...setData, id: makeId() }] } : m)));
    setLastLogged(members[at]?.exercise?.id ?? null);
    if (n > 1) setActive((at + 1) % n);
  };

  // Replace the reps/weight of the set with id `id`, keeping its id and position.
  const updateSet = (id, setData) => {
    updateActive(prev => prev.map(s => (s.id === id ? { ...s, ...setData } : s)));
  };

  const removeSetAtIndex = (index) => {
    updateActive(prev => prev.filter((_, i) => i !== index));
  };

  // Put a removed set back at its old position (clamped if the list has shrunk since).
  // `exerciseId` (optional) is the member it was removed from (default: the current one);
  // ignored if that exercise is no longer being logged.
  const insertSetAt = (set, index, exerciseId) => {
    setMembers(prev => {
      const mi = exerciseId === undefined
        ? activeRef.current
        : prev.findIndex(m => m.exercise?.id === exerciseId);
      if (mi < 0 || !prev[mi]) return prev;
      const list = prev[mi].sets;
      if (list.some(s => s.id === set.id)) return prev;
      const at = Math.min(Math.max(index, 0), list.length);
      return prev.map((m, i) => (i === mi ? { ...m, sets: [...list.slice(0, at), set, ...list.slice(at)] } : m));
    });
  };

  const resetExerciseState = useCallback(() => {
    setMembers([]);
    setActive(0);
    setLastLogged(null);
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
    members,
    activeMember: active,
    isSuperset,
    lastLogged,
    returnIndex,
    returnEntry,
    adjustReturnIndex,
    handleExerciseSelect,
    openSuperset,
    addMember,
    handleSetComplete,
    updateSet,
    removeSetAtIndex,
    insertSetAt,
    resetExerciseState,
    setStep,
  };
};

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
  // Exercise ids of superset members marked finished (skipped by the rotation). UI-only: not persisted.
  const [finished, setFinished] = useState(() => new Set());

  const current = members[active] ?? null;
  const currentExercise = current?.exercise ?? null;
  const sets = current?.sets ?? [];
  const targetSets = current?.targetSets ?? null;
  const isSuperset = members.length > 1;
  const isFinished = (m) => finished.has(m?.exercise?.id);
  const activeCount = members.filter(m => !isFinished(m)).length;
  // Logging moves on to another member only while 2+ are active; with one left it's a plain exercise.
  const rotating = activeCount > 1;

  // The next active member after index `from` (wrapping), or `from` if there is none.
  const nextActive = (from, list = members, done = finished) => {
    const n = list.length;
    for (let k = 1; k < n; k += 1) {
      const i = (from + k) % n;
      if (!done.has(list[i]?.exercise?.id)) return i;
    }
    return from;
  };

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
    setFinished(new Set());
    setLastLogged(null);
    setReturnIndex(opts.returnIndex ?? null);
    setReturnEntry(opts.returnEntry ?? null);
    setStep(STEPS.LOG_SETS);
  }, []);

  // Open a superset: `list` is its members in order ([{ exercise, sets, targetSets? }]).
  // A reopened one continues after `opts.lastLogged` (an exercise id), else after the last member
  // with the most sets; one with no sets yet (from a template) starts at its first member
  // (`opts.lastLogged` is then ignored).
  // `opts.returnIndex`/`opts.returnEntry` as for handleExerciseSelect.
  const openSuperset = useCallback((list, opts = {}) => {
    const next = list.map(m => member(m.exercise, m.sets, m.targetSets));
    let lastIdx = next.findIndex(m => m.exercise?.id === opts.lastLogged);
    if (next.every(m => m.sets.length === 0)) {
      lastIdx = next.length - 1; // first member is current; no set logged yet
    } else if (lastIdx === -1) {
      const most = Math.max(...next.map(m => m.sets.length));
      next.forEach((m, i) => { if (m.sets.length === most) lastIdx = i; });
    }
    setMembers(next);
    setActive(next.length ? (lastIdx + 1) % next.length : 0);
    setFinished(new Set());
    setLastLogged(next.some(m => m.sets.length) ? next[lastIdx]?.exercise?.id ?? null : null);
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
    // a member the user jumped to since the last log stays current
    const jumped = lastIdx !== -1 && lastLogged != null && active !== nextActive(lastIdx);
    if (lastIdx !== -1 && !jumped) setActive(nextActive(lastIdx, next));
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
    if (n > 1) setActive(nextActive(at));
  };

  // Exercise id of a member just finished by a hold: the click ending that press must not
  // restore it. Kept here because finishing the current member remounts the screen (new chips).
  // Cleared once the press ends (`endMemberPress`) or a new one starts.
  const swallowRef = useRef(null);
  const endMemberPress = () => { swallowRef.current = null; };

  // Tap a member: it becomes current (a finished one is restored to the rotation).
  const jumpToMember = (index) => {
    const m = members[index];
    if (!m) return;
    if (swallowRef.current != null && swallowRef.current === m.exercise?.id) {
      swallowRef.current = null;
      return;
    }
    if (finished.has(m.exercise?.id)) {
      setFinished(prev => {
        const next = new Set(prev);
        next.delete(m.exercise?.id);
        return next;
      });
    }
    setActive(index);
  };

  // Long-press a member: finished, so the rotation skips it. The last active member can't be
  // finished. Finishing the current one moves on to the next active member.
  // `opts.held`: finished by a press still in progress (its closing click is ignored).
  const finishMember = (index, opts = {}) => {
    const m = members[index];
    if (!m || members.length < 2 || isFinished(m) || activeCount < 2) return;
    const done = new Set(finished);
    done.add(m.exercise?.id);
    setFinished(done);
    if (opts.held) swallowRef.current = m.exercise?.id;
    if (index === active) setActive(nextActive(index, members, done));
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
    setFinished(new Set());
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
    finishedMembers: members.map(isFinished),
    rotating,
    jumpToMember,
    finishMember,
    endMemberPress,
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

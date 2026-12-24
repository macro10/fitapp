import { useEffect, useRef, useState } from "react";
import { ExerciseScreen } from "./ExerciseScreen";
import { CardioScreen } from "./CardioScreen";
import { WorkoutExerciseList } from "./WorkoutExerciseList";
import { CancelWorkoutDialog } from "./CancelWorkoutDialog";
import { STEPS } from '../../constants/workout';

// Import custom hooks
import { useWorkoutLogger } from '../../hooks/useWorkoutLogger';
import { useExerciseLogger } from '../../hooks/useExerciseLogger';
import { useCancelWorkout } from '../../hooks/useCancelWorkout';
import { useParams } from 'react-router-dom';
import { useAuth } from "../../contexts/AuthContext";
import { useWorkouts } from "../../contexts/WorkoutContext";
import { FIRST_SET_LOGGED, rememberSeen, wasSeen } from "../../utils/seenOnce";
import { useExercises } from "../../contexts/ExerciseContext";
import { useNav, Redirect, useBack } from '../../contexts/NavigationContext';
import useExerciseHistory from '../../hooks/useExerciseHistory';
import useLiveBests from '../../hooks/useLiveBests';
import { rowPrKinds } from '../../utils/livePr';
import useExerciseSessionHistory, { formatLastSession } from '../../hooks/useExerciseSessionHistory';
import { defaultWeight as unitDefaultWeight, prefillSet, sessionInUnit, snapWeight } from '../../utils/setEntry';
import { useWeightUnit } from '../../contexts/PreferencesContext';
import { getBodyWeightEntries, saveBodyWeightEntry } from '../../api';
import { isBodyweight } from '../../utils/setLoad';
import { entryOnOrBefore, keepBodyWeight, prefillWeight, toDateKey, wheelParts } from '../../utils/bodyWeight';

import { DEFAULT_WORKOUT_NAME, getDraft } from '../../utils/workoutDrafts';
import { canOpenDraft, savedRowOf } from '../../utils/workoutEdit';
import { exerciseVolume } from '../../utils/workoutDetail';
import { formatVolume, normalizeUnit } from '../../utils/weight';
import { formatElapsed, formatSetSummary, setsVolume } from '../../utils/workoutSummary';
import {
  cardioPrefill,
  formatCardioLine,
  getLastDistanceUnit,
  isCardio,
  isCardioEntry,
  rememberDistanceUnit,
} from '../../utils/cardio';

// UI Component imports
import { Button } from "../ui/button";
import { Alert, AlertDescription } from "../ui/alert";
import { TopBar } from "../ui/top-bar";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { ActionMenu } from "../ui/action-menu";
import { ConfirmSheet } from "../ui/sheet";
import { undoToast } from "../ui/undo-toast";
import { toast } from "../../hooks/use-toast";

import { Loader2, Plus, RotateCcw, Trash2Icon } from "lucide-react";

// A save that fails had disabled its button, which lost the focus: the message takes it.
const takeFocus = (element) => element?.focus();

// Current time, re-rendering every second (drives the elapsed clock).
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// Indices of the done exercises in the same superset as workoutExercises[index] (in list order),
// or just [index] for a plain exercise (or a group left with one member).
function supersetIndices(workoutExercises, index) {
  const group = workoutExercises[index]?.superset_group;
  if (group == null) return [index];
  const all = workoutExercises
    .map((e, i) => (e.superset_group === group ? i : -1))
    .filter((i) => i !== -1);
  return all.length > 1 ? all : [index];
}

export default function WorkoutLoggerPage() {
  const { draftId } = useParams();
  if (!draftId) return <Redirect to="/" />;
  // Remount per draft so all state is reloaded from that draft
  return <StoredWorkout key={draftId} draftId={draftId} />;
}

// Every way into a workout stores its draft first, so without one it was finished or cancelled.
function StoredWorkout({ draftId }) {
  const { user } = useAuth();
  const [stored] = useState(() => getDraft(draftId)); // once: an open workout that gets empty isn't stored
  if (!canOpenDraft(stored, user)) return <Redirect to="/" />;
  const { editing } = stored;
  return <WorkoutLogger draftId={draftId} backTo={editing ? `/workouts/${editing.workoutId}` : "/"} />;
}

function WorkoutLogger({ draftId, backTo }) {
  const nav = useNav();
  const { itemKey } = useParams(); // set on the exercise screen's route
  const workoutPath = `/log/${encodeURIComponent(draftId)}`;
  const goBack = useBack(backTo);
  const leaveDeleted = () => nav.back({ fallback: "/", steps: 2 }); // the workout's page is right below, and is gone too
  const { user, username } = useAuth();
  // the empty exercise screen says how to log, until the user's first set ever: no saved workouts (once the list
  // is known, so it never flashes for a user with history) and no set logged on this device
  const { workouts: savedWorkouts, loaded: workoutsLoaded } = useWorkouts();
  const [firstSetLogged, setFirstSetLogged] = useState(() => wasSeen(FIRST_SET_LOGGED, username));
  const firstSetHint = !firstSetLogged && !!workoutsLoaded && savedWorkouts.length === 0;
  // the preference: unit for newly started exercises and every weight/volume shown
  const weightUnit = useWeightUnit();
  const {
    exercises,
    exerciseMap,
    error: exercisesError,
    loadExercises,
  } = useExercises();

  const {
    workoutExercises,
    workoutName,
    templateName,
    setWorkoutName,
    initialCurrentExercise,
    pick,
    setCurrentExerciseState,
    parkExercise,
    restTimerStart,
    setRestTimerStart,
    error,
    addExerciseToWorkout,
    removeExerciseAtIndex,
    removeExercisesByIds,
    insertExercisesAt,
    insertExerciseAt,
    queue,
    removeQueuedAtIndex,
    insertQueuedAt,
    startedAt,
    handleFinishWorkout,
    clearWorkout,
    isSaving,
    keepDraft,
    editing,
    hasChanges,
    conflict,
    takeNewest,
    deleteEditedWorkout,
  } = useWorkoutLogger(draftId, { leave: goBack, leaveDeleted });

  const {
    currentExercise,
    sets,
    step,
    targetSets,
    weightUnit: memberUnit,
    members,
    activeMember,
    isSuperset,
    lastLogged,
    finishedMembers,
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
    setStep
  } = useExerciseLogger(initialCurrentExercise, setCurrentExerciseState, weightUnit);

  // Sets logged on the exercise being logged (every member's, for a superset).
  const loggedSetCount = members.reduce((n, m) => n + m.sets.length, 0);

  const hasUnsavedWork = editing ? hasChanges : workoutExercises.length > 0 || queue.length > 0 ||
    loggedSetCount > 0 || 
    (workoutName !== DEFAULT_WORKOUT_NAME && workoutName !== templateName);

  const handleCancelConfirm = () => {
    clearWorkout();
    resetExerciseState();
    goBack();
  };

  const {
    showCancelDialog,
    setShowCancelDialog,
    handleCancelWorkout
  } = useCancelWorkout(hasUnsavedWork, handleCancelConfirm);

  const { getExerciseDefaults } = useExerciseHistory();
  // Live PR (no marks in edit mode): bests of the current exercise and every done one
  const liveBestsById = useLiveBests([currentExercise, ...workoutExercises.map((e) => exerciseMap?.[e.exercise])], !editing);
  const { sessions: historySessions, loading: historyLoading, error: historyError, reload: reloadHistory } = useExerciseSessionHistory(currentExercise?.id);

  useEffect(() => {
    if (!user) {
      nav.replace("/auth");
      return;
    }
    // Load exercises from context (cache + revalidate)
    loadExercises().catch(() => {});
  }, [user, nav, loadExercises]);

  // An exercise (or superset) stepped out of (←) with sets logged; finishing the workout saves it.
  const inProgress = currentExercise && loggedSetCount > 0 ? currentExercise : null;
  const isMember = (id) => members.some((m) => m.exercise?.id === id);

  // The in-progress exercise shows in its own row, not again in the queue.
  const visibleQueue = queue
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !currentExercise || !isMember(item.exercise?.id));

  // The reopened entry of an exercise that is open, if it was in the workout already.
  const reopenedEntry = (id) => [returnEntry ?? []].flat().find((e) => e.exercise === id);

  // What Done/Finish saves: the exercise, or for a superset its members with sets (in order).
  const toExerciseData = () => {
    const data = members
      .filter((m) => m.sets.length > 0)
      .map((m) => ({
        ...savedRowOf(reopenedEntry(m.exercise.id)),
        exercise: m.exercise.id,
        sets: m.sets.length,
        reps_per_set: m.sets.map((s) => s.reps),
        weights_per_set: m.sets.map((s) => s.weight),
        weight_unit: m.weightUnit,
        ...(isSuperset && m.exercise.id === lastLogged ? { last_logged: true } : {}),
        // a reopened superset keeps its group (a member dropped on Done can rejoin it via Undo)
        ...(isSuperset && Array.isArray(returnEntry) && returnEntry[0]?.superset_group != null
          ? { superset_group: returnEntry[0].superset_group }
          : {}),
      }));
    if (isSuperset) return data;
    // a reopened superset member goes back into its superset
    return data[0] && returnEntry?.superset_group != null
      ? { ...data[0], superset_group: returnEntry.superset_group }
      : data[0];
  };
  const entryCount = () => members.filter((m) => m.sets.length > 0).length;

  // Open the exercise screen for `exercise`. Re-opening the in-progress one resumes it;
  // starting a different one first completes the in-progress one so its sets aren't lost.
  const startExercise = (exercise) => {
    if (inProgress && isMember(exercise.id)) {
      setStep(STEPS.LOG_SETS);
      return;
    }
    if (inProgress) addExerciseToWorkout(toExerciseData(), returnIndex);
    resetExerciseState();
    const target = queue.find((q) => q.exercise?.id === exercise.id)?.target_sets ?? null;
    setRestTimerStart(null); // timer starts at this exercise's first set
    handleExerciseSelect(exercise, target);
  };
  // Start a queued template superset: its members in template order, with their target sets
  // (an in-progress exercise is completed first, as for a single one).
  const startQueuedSuperset = (items) => {
    if (inProgress) addExerciseToWorkout(toExerciseData(), returnIndex);
    resetExerciseState();
    setRestTimerStart(null);
    openSuperset(items.map((q) => ({ exercise: q.exercise, sets: [], targetSets: q.target_sets ?? null })));
  };
  const startExerciseRef = useRef(startExercise);
  startExerciseRef.current = startExercise;

  // A superset partner picked in the selector joins the exercise being logged.
  const addPartner = (exercise) => {
    if (!currentExercise) return startExercise(exercise);
    const target = queue.find((q) => q.exercise?.id === exercise.id)?.target_sets ?? null;
    addMember(exercise, target);
  };
  const addPartnerRef = useRef(addPartner);
  addPartnerRef.current = addPartner;

  // Open what was picked in the selector. The draft drops it once it is open.
  const pickRef = useRef(pick);
  useEffect(() => {
    const picked = pickRef.current;
    pickRef.current = null; // once: StrictMode runs effects twice
    if (picked?.superset) addPartnerRef.current(picked.exercise);
    else if (picked) startExerciseRef.current(picked.exercise);
  }, []);

  // A set-delete Undo spans superset members (the screen remounts per member; Undo restores
  // into the member it came from) but ends when the exercise screen is left.
  const undoSetRef = useRef(null);
  const onExerciseScreen = step === STEPS.LOG_SETS && !!currentExercise && !isSaving; // nothing changes during a save
  useEffect(() => {
    if (!onExerciseScreen) undoSetRef.current?.dismiss();
  }, [onExerciseScreen]);
  // An Undo works on this screen's draft, so it can't outlive it
  const undoEntryRef = useRef(null);
  useEffect(() => () => {
    undoSetRef.current?.dismiss();
    undoEntryRef.current?.dismiss();
  }, []);

  // The selector on top of this workout: it stores the pick in the draft and goes back here.
  const openSelector = (params = "") => {
    keepDraft();
    nav.go(`${workoutPath}/add${params}`);
  };
  // "+ Superset": pick a partner, hiding exercises already in this superset.
  const openSupersetPicker = () => {
    const exclude = members.map((m) => m.exercise?.id).filter((id) => id != null).join(",");
    openSelector(`?superset=1&exclude=${encodeURIComponent(exclude)}`);
  };

  // The exercise's detail page; the draft (incl. the open exercise and its sets) is kept so
  // back returns to the same exercise screen.
  const openExerciseDetails = (exerciseId) => {
    undoSetRef.current?.dismiss(); // a set-delete Undo can't outlive the logger
    keepDraft();
    nav.go(`/exercises/${exerciseId}`);
  };

  // Reopen a completed exercise (or a whole superset, from any of its members) to amend it: it
  // moves back into the exercise screen with its sets and returns to the same list position on Done.
  // A superset resumes at the member after the one logged most recently.
  const openCompleted = (index) => {
    const group = supersetIndices(workoutExercises, index);
    const entries = group.map((i) => workoutExercises[i]);
    const list = entries.map((e) => ({ entry: e, exercise: exerciseMap?.[e?.exercise] }));
    if (!list.length || list.some((m) => !m.exercise)) return; // rows can't be opened until exercises have loaded
    let at = group[0];
    if (inProgress) {
      addExerciseToWorkout(toExerciseData(), returnIndex);
      if (returnIndex != null && returnIndex <= at) at += entryCount(); // it lands before this one
    }
    if (entries.length > 1) removeExercisesByIds(entries.map((e) => e.id));
    else removeExerciseAtIndex(at);
    resetExerciseState();
    setRestTimerStart(null);
    const setsOf = (entry) => {
      const n = entry.sets ?? (entry.reps_per_set || []).length;
      return Array.from({ length: n }, (_, i) => ({
        reps: entry.reps_per_set?.[i] ?? 0,
        weight: entry.weights_per_set?.[i] ?? 0,
      }));
    };
    if (entries.length > 1) {
      openSuperset(
        list.map((m) => ({ exercise: m.exercise, sets: setsOf(m.entry), weightUnit: normalizeUnit(m.entry.weight_unit) })),
        { lastLogged: entries.find((e) => e.last_logged)?.exercise, returnIndex: at, returnEntry: entries }
      );
      return;
    }
    handleExerciseSelect(list[0].exercise, null, {
      sets: setsOf(entries[0]), weightUnit: normalizeUnit(entries[0].weight_unit), returnIndex: at, returnEntry: entries[0],
    });
  };

  // A reopened exercise (or superset) left with zero sets is removed from the workout, with Undo.
  const closeEmptyExercise = () => {
    if (returnEntry && returnIndex != null) {
      const entry = returnEntry;
      const index = returnIndex;
      const group = Array.isArray(entry);
      undoEntryRef.current = undoToast({
        title: `${group ? "Superset" : currentExercise?.name ?? "Exercise"} removed`,
        onUndo: () => (group ? insertExercisesAt(entry, index) : insertExerciseAt(entry, index)),
      });
    }
    resetExerciseState();
  };

  // Done: add the exercise to the workout (nothing if no sets) and return to the workout.
  // A superset closes as a whole: members without sets are dropped, and a lone survivor
  // is saved as a plain exercise.
  const handleExerciseDone = () => {
    if (loggedSetCount === 0) return closeEmptyExercise();
    addExerciseToWorkout(toExerciseData(), returnIndex);
    // members of a reopened superset emptied of sets are dropped, with Undo (back into the superset)
    if (Array.isArray(returnEntry) && returnIndex != null) {
      const setsOf = (id) => members.find((m) => m.exercise?.id === id)?.sets.length ?? 0;
      const dropped = returnEntry
        .map((entry, i) => ({ entry, at: returnIndex + i }))
        .filter(({ entry }) => setsOf(entry.exercise) === 0);
      if (dropped.length) {
        const names = dropped.map(({ entry }) => exerciseMap?.[entry.exercise]?.name ?? "Exercise");
        undoEntryRef.current = undoToast({
          title: `${names.join(", ")} removed`,
          onUndo: () => dropped.forEach(({ entry, at }) => insertExerciseAt(entry, at)),
        });
      }
    }
    resetExerciseState();
  };

  // Bodyweight Exercise in the draft: the Body Weight Entries (fetched on mount, so a weigh-in added
  // on the body weight screen shows on return); sets count the entry on/before today.
  const hasBodyweight = members.some((m) => isBodyweight(m.exercise)) ||
    workoutExercises.some((e) => isBodyweight(exerciseMap?.[e.exercise]));
  const [bodyWeightEntries, setBodyWeightEntries] = useState(null);
  useEffect(() => {
    if (!hasBodyweight) return undefined;
    let cancelled = false;
    getBodyWeightEntries()
      .then((entries) => { if (!cancelled) setBodyWeightEntries(entries || []); })
      .catch(() => {}); // unknown (null): no line and no weigh-in prompt
    return () => { cancelled = true; };
  }, [hasBodyweight]);
  // Matched by the local date, as the server snapshots by the Workout Day.
  const bodyWeightEntry = bodyWeightEntries ? entryOnOrBefore(bodyWeightEntries, editing?.day ?? toDateKey()) : null;
  // A saved row keeps its Body Weight Used; any other takes the entry above.
  const bodyWeightOf = (entry) => {
    if (entry?.row_id == null) return bodyWeightEntry;
    if (entry.body_weight_used == null) return null;
    return { weight: Number(entry.body_weight_used), weight_unit: entry.body_weight_used_unit };
  };
  const bodyWeightOfOpen = (exercise) => bodyWeightOf(reopenedEntry(exercise?.id));

  // Weigh-in prompt: no entry on/before today. Skip hides it for that exercise in this workout (kept per
  // draft in sessionStorage, so leaving for the detail/body weight screen doesn't bring it back).
  const skippedKey = `weighInSkipped:${draftId}`;
  const [weighInSkipped, setWeighInSkipped] = useState(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem(skippedKey)) || []); } catch { return new Set(); }
  });
  const skipWeighIn = (id) => setWeighInSkipped((prev) => {
    const next = new Set(prev).add(id);
    try { sessionStorage.setItem(skippedKey, JSON.stringify([...next])); } catch { /* best effort */ }
    return next;
  });
  const weighInFor = (exercise) => {
    if (editing || !isBodyweight(exercise) || !bodyWeightEntries || bodyWeightEntry || weighInSkipped.has(exercise.id)) return null;
    const prefill = prefillWeight(bodyWeightEntries, weightUnit);
    const { whole, tenth } = wheelParts(prefill, weightUnit); // clamped into the wheels' range
    return {
      unit: weightUnit,
      initialWeight: whole + tenth / 10,
      onSkip: () => skipWeighIn(exercise.id),
      onSave: async (weight) => {
        try {
          // Dated the user's local today, like the Body weight page
          const saved = await saveBodyWeightEntry({ date: toDateKey(), weight, weight_unit: weightUnit });
          keepBodyWeight(saved);
          setBodyWeightEntries((prev) => [...(prev || []).filter((e) => e.date !== saved.date), saved]);
        } catch {
          toast({ title: "Couldn't save body weight", variant: "destructive" });
        }
      },
    };
  };

  // The body weight screen; the draft is kept so back returns to the same exercise screen.
  const openBodyWeight = () => {
    undoSetRef.current?.dismiss();
    keepDraft();
    nav.go('/body-weight');
  };

  // ← and swipe: back to the workout, where the exercise stays: in progress with its sets, or waiting
  // without (a reopened one as it was). Back never removes anything.
  const handleExerciseBack = () => {
    if (loggedSetCount > 0) {
      setStep(STEPS.SELECT_EXERCISE);
      return;
    }
    parkExercise();
    resetExerciseState();
  };

  // The exercise screen is a route over the workout (ADR 0009); the draft says what is open, the URL whether it shows.
  // Its key is the exercise's id (a superset's: its first member's).
  const openKey = onExerciseScreen ? String(members[0]?.exercise?.id ?? currentExercise.id) : null;
  const showExercise = openKey != null && itemKey === openKey;
  const exercisePath = (key) => `${workoutPath}/exercise/${encodeURIComponent(key)}`;
  const [openAsked, setOpenAsked] = useState(0); // a tap on the workout screen that opens an exercise
  const askOpen = () => setOpenAsked((n) => n + 1);
  const leaveExercise = () => nav.back({ fallback: workoutPath });
  // Forward (or a link) to an item of this draft opens it, as a tap on its row would.
  const openByKey = (key) => {
    const id = Number(key);
    if (currentExercise && String(members[0]?.exercise?.id ?? currentExercise.id) === key) {
      setStep(STEPS.LOG_SETS);
      return true;
    }
    const queued = visibleQueue.find((q) => q.item.exercise?.id === id);
    if (queued) {
      const groupId = queued.item.superset_group;
      const group = groupId != null ? visibleQueue.filter((q) => q.item.superset_group === groupId) : [];
      if (group.length > 1) startQueuedSuperset(group.map((q) => q.item));
      else startExercise(queued.item.exercise);
      return true;
    }
    const index = workoutExercises.findIndex((e) => e.exercise === id);
    if (index < 0 || !exerciseMap?.[id]) return false;
    openCompleted(index);
    return true;
  };
  const shownRef = useRef({ itemKey, openKey, openAsked });
  useEffect(() => {
    const last = shownRef.current;
    shownRef.current = { itemKey, openKey, openAsked };
    if (isSaving || pick) return; // a pick waiting to be opened decides first
    if (itemKey) {
      if (openKey) {
        if (openKey !== itemKey) nav.replace(exercisePath(openKey));
      } else if (last.itemKey && last.openKey) leaveExercise(); // closed here (Done)
      else if (!openByKey(itemKey)) nav.replace(workoutPath); // a link to an exercise not in the draft
    } else if (openKey) {
      if (last.itemKey) handleExerciseBack(); // left by back or swipe
      else if (openAsked !== last.openAsked) nav.go(exercisePath(openKey));
    }
  }, [itemKey, openKey, openAsked, isSaving, pick]); // eslint-disable-line react-hooks/exhaustive-deps

  // A superset moves on to the next active member after each log; a second tap of a double tap
  // would land on that member, so a log right after another is ignored there.
  const lastLogAtRef = useRef(0);
  const handleLogSet = (set) => {
    const now = Date.now();
    if (rotating && now - lastLogAtRef.current < 400) return;
    lastLogAtRef.current = now;
    handleSetComplete(set);
    setRestTimerStart(now);
  };

  // Wheel prefill for the next set: last session's same-index set → its last set →
  // this session's last set / history defaults. Past weights are converted into the
  // exercise's unit and snapped (135 lb → 60 kg).
  // A Bodyweight Exercise starts at 0 added weight and skips a last session without a Body Weight
  // Used (legacy: its weights were typed body weights, not added weight).
  const wheelDefaults = () => {
    const bodyweight = isBodyweight(currentExercise);
    const fallback = sets.length > 0
      ? { defaultReps: String(sets[sets.length - 1].reps), defaultWeight: String(sets[sets.length - 1].weight) }
      : bodyweight
        ? { defaultReps: getExerciseDefaults(currentExercise.id, memberUnit).defaultReps, defaultWeight: '0' }
        : getExerciseDefaults(currentExercise.id, memberUnit);
    const last = historySessions[0];
    const lastUsable = bodyweight && last && last.body_weight_used == null ? null : last;
    const p = prefillSet(sessionInUnit(lastUsable, memberUnit), sets.length, {
      reps: Number(fallback.defaultReps),
      weight: Number(fallback.defaultWeight),
    });
    const weight = snapWeight(p.weight, undefined, memberUnit) ?? (bodyweight ? 0 : unitDefaultWeight(memberUnit));
    return { defaultReps: String(p.reps), defaultWeight: String(weight) };
  };

  // Cardio: one entry per open, saved straight into the workout (never "in progress"). A new
  // entry is prefilled from the last session of the exercise (an entry of it already in this
  // workout, else the newest past session with a cardio entry); a reopened one shows its values.
  if (showExercise && isCardio(currentExercise)) {
    const reopened = returnEntry && !Array.isArray(returnEntry) && returnIndex != null ? returnEntry : null;
    const prefill = reopened ? null : [
      ...workoutExercises.filter((e) => e.exercise === currentExercise.id).reverse(),
      ...historySessions,
    ].map(cardioPrefill).find(Boolean) ?? null;
    return (
      <CardioScreen
        key={currentExercise.id}
        exercise={currentExercise}
        memoryKey={`cardio:${draftId}:${currentExercise.id}:${reopened?.id ?? "new"}`}
        initial={reopened ?? prefill}
        defaultUnit={getLastDistanceUnit()}
        isUpdate={!!reopened}
        lastSessionLine={formatLastSession(historySessions.find(isCardioEntry))}
        historySessions={historySessions}
        historyPrs={currentExercise ? liveBestsById[currentExercise.id]?.prs ?? null : null}
        historyLoading={historyLoading}
        historyError={historyError}
        onRetryHistory={reloadHistory}
        onSave={(entry) => {
          if (entry.distance != null) rememberDistanceUnit(entry.distance_unit);
          addExerciseToWorkout({ ...savedRowOf(reopened), exercise: currentExercise.id, ...entry }, returnIndex);
          resetExerciseState();
        }}
        onClear={closeEmptyExercise}
        onBack={leaveExercise}
      />
    );
  }

  if (showExercise) {
    return (
      <ExerciseScreen
        // fresh screen state (wheels, edit, Undo) per superset member
        key={currentExercise.id}
        exercise={currentExercise}
        members={members.map((m) => m.exercise)}
        activeMember={activeMember}
        finishedMembers={finishedMembers}
        onSelectMember={jumpToMember}
        onFinishMember={finishMember}
        onMemberPressEnd={endMemberPress}
        onAddSuperset={openSupersetPicker}
        undoRef={undoSetRef}
        sets={sets}
        targetSets={targetSets}
        onLogSet={(set) => {
          rememberSeen(FIRST_SET_LOGGED, username);
          setFirstSetLogged(true);
          handleLogSet(set);
        }}
        firstSetHint={firstSetHint}
        onUpdateSet={updateSet}
        onRemoveSet={removeSetAtIndex}
        onRestoreSet={(set, index) => insertSetAt(set, index, currentExercise.id)}
        onDone={handleExerciseDone}
        onBack={leaveExercise}
        onOpenDetails={() => openExerciseDetails(currentExercise.id)}
        bodyWeightEntry={bodyWeightOfOpen(currentExercise)}
        onOpenBodyWeight={openBodyWeight}
        weighIn={weighInFor(currentExercise)}
        showRestTimer={!editing}
        restTimerStart={restTimerStart}
        lastSessionLine={formatLastSession(historySessions[0], new Date(), memberUnit, currentExercise)}
        historySessions={historySessions}
        historyPrs={currentExercise ? liveBestsById[currentExercise.id]?.prs ?? null : null}
        lastSession={historySessions[0]}
        liveBests={currentExercise ? liveBestsById[currentExercise.id] ?? null : null}
        unit={memberUnit}
        historyLoading={historyLoading}
        historyError={historyError}
        onRetryHistory={reloadHistory}
        {...wheelDefaults()}
      />
    );
  }

  return (
    <WorkoutScreen
      editing={!!editing}
      conflict={!!conflict}
      onTakeNewest={takeNewest}
      onDeleteWorkout={deleteEditedWorkout}
      onBack={goBack}
      onAddExercise={() => openSelector()}
      workoutName={workoutName}
      setWorkoutName={setWorkoutName}
      startedAt={startedAt}
      error={error}
      isSaving={isSaving}
      exercisesReady={exercises?.length > 0}
      namesResolved={exercises?.length > 0 || !!exercisesError}
      exerciseMap={exerciseMap}
      liveBests={liveBestsById}
      workoutExercises={workoutExercises}
      inProgress={currentExercise || null} // listed even without sets, so it can always be reopened
      inProgressName={members.map((m) => m.exercise?.name).join(" · ")}
      inProgressMembers={isSuperset ? members.map((m) => ({
        name: m.exercise?.name, sets: m.sets, weightUnit: m.weightUnit, bodyweight: isBodyweight(m.exercise) && !!bodyWeightOfOpen(m.exercise),
      })) : null}
      inProgressSets={members.flatMap((m) => m.sets)}
      inProgressVolume={members.reduce((v, m) => v + setsVolume(m.sets, m.weightUnit, m.exercise, bodyWeightOfOpen(m.exercise)), 0)}
      bodyWeightOf={bodyWeightOf}
      unit={weightUnit}
      inProgressTarget={isSuperset ? null : targetSets}
      inProgressIndex={returnIndex}
      adjustInProgressIndex={adjustReturnIndex}
      visibleQueue={visibleQueue}
      onOpenCompleted={(...args) => { askOpen(); openCompleted(...args); }}
      onResume={() => { askOpen(); setStep(STEPS.LOG_SETS); }}
      onStartQueued={(exercise) => { askOpen(); startExercise(exercise); }}
      onStartQueuedSuperset={(items) => { askOpen(); startQueuedSuperset(items); }}
      removeExerciseAtIndex={removeExerciseAtIndex}
      removeExercisesByIds={removeExercisesByIds}
      insertExerciseAt={insertExerciseAt}
      insertExercisesAt={insertExercisesAt}
      removeQueuedAtIndex={removeQueuedAtIndex}
      insertQueuedAt={insertQueuedAt}
      onFinish={() => handleFinishWorkout(inProgress ? toExerciseData() : null, returnIndex)}
      onDiscard={handleCancelWorkout}
      showCancelDialog={showCancelDialog}
      setShowCancelDialog={setShowCancelDialog}
      onDiscardConfirm={handleCancelConfirm}
    />
  );
}

function WorkoutScreen({
  editing,
  conflict,
  onTakeNewest,
  onDeleteWorkout,
  onBack,
  onAddExercise,
  workoutName,
  setWorkoutName,
  startedAt,
  error,
  isSaving,
  exercisesReady,
  namesResolved,
  exerciseMap,
  liveBests = {},
  workoutExercises,
  inProgress,
  inProgressName,
  inProgressMembers,
  inProgressSets,
  inProgressVolume,
  bodyWeightOf,
  unit,
  inProgressTarget,
  inProgressIndex,
  adjustInProgressIndex,
  visibleQueue,
  onOpenCompleted,
  onResume,
  onStartQueued,
  onStartQueuedSuperset,
  removeExerciseAtIndex,
  removeExercisesByIds,
  insertExerciseAt,
  insertExercisesAt,
  removeQueuedAtIndex,
  insertQueuedAt,
  onFinish,
  onDiscard,
  showCancelDialog,
  setShowCancelDialog,
  onDiscardConfirm,
}) {
  const now = useNow();

  // Undo toasts belong to this draft; drop them if the logger goes away.
  const undoRef = useRef(null);
  useEffect(() => () => undoRef.current?.dismiss(), []);

  const nameOf = (id) => exerciseMap?.[id]?.name ?? (namesResolved ? "Unknown Exercise" : null);

  // Remove a done exercise, or a whole superset (all its members), with Undo.
  const removeCompleted = (index) => {
    const group = supersetIndices(workoutExercises, index);
    const entries = group.map((i) => workoutExercises[i]).filter(Boolean);
    if (!entries.length) return;
    const isGroup = entries.length > 1;
    const at = group[0];
    // A reopened in-progress exercise sits before workoutExercises[inProgressIndex]; keep it there.
    const wasBefore = inProgress && inProgressIndex != null && at < inProgressIndex;
    const n = entries.length;
    if (isGroup) removeExercisesByIds(entries.map((e) => e.id));
    else removeExerciseAtIndex(at);
    if (wasBefore) adjustInProgressIndex((r) => r - n);
    undoRef.current = undoToast({
      title: `${isGroup ? "Superset" : nameOf(entries[0].exercise) ?? "Exercise"} removed`,
      onUndo: () => {
        if (isGroup) insertExercisesAt(entries, at);
        else insertExerciseAt(entries[0], at);
        adjustInProgressIndex((r) => (at < r || (at === r && wasBefore) ? r + n : r));
      },
    });
  };

  const skipQueued = (queueIndex) => {
    const item = visibleQueue.find((q) => q.index === queueIndex)?.item;
    if (!item) return;
    removeQueuedAtIndex(queueIndex);
    undoRef.current = undoToast({
      title: `${item.exercise?.name ?? "Exercise"} skipped`,
      onUndo: () => insertQueuedAt(item, queueIndex),
    });
  };

  // Skip a queued template superset (all its visible members), with Undo.
  const skipQueuedSuperset = (group) => {
    [...group].sort((a, b) => b.index - a.index).forEach(({ index }) => removeQueuedAtIndex(index));
    undoRef.current = undoToast({
      title: "Superset skipped",
      onUndo: () => [...group].sort((a, b) => a.index - b.index)
        .forEach(({ item, index }) => insertQueuedAt(item, index)),
    });
  };

  // One row per done exercise; a superset is one card (at its first member) listing its members.
  // A done Bodyweight Exercise row counts the current Body Weight Entry until saved (the server snapshots it).
  const withBodyWeight = (e) => {
    const used = isBodyweight(exerciseMap?.[e.exercise]) ? bodyWeightOf(e) : null;
    return used ? { ...e, body_weight_used: used.weight, body_weight_used_unit: used.weight_unit } : e;
  };
  const rowVolumeOf = (e) => exerciseVolume(withBodyWeight(e), exerciseMap);
  const isPr = (e) => rowPrKinds(exerciseMap?.[e.exercise], withBodyWeight(e), liveBests[e.exercise]).length > 0;
  const summaryOf = (e) => formatSetSummary(e.reps_per_set, e.weights_per_set, e.sets, unit, normalizeUnit(e.weight_unit),
    { bodyweight: withBodyWeight(e) !== e, other: true });
  const doneRows = [];
  workoutExercises.forEach((entry, index) => {
    const group = supersetIndices(workoutExercises, index);
    if (group[0] !== index) return; // a later superset member: already on its card
    const entries = group.map((i) => workoutExercises[i]);
    const isGroup = entries.length > 1;
    const names = entries.map((e) => nameOf(e.exercise));
    doneRows.push({
      key: entry.id ?? `done-${index}`,
      startIndex: index,
      state: "done",
      name: isGroup ? (names.every(Boolean) ? names.join(" · ") : null) : names[0],
      detail: isGroup
        ? undefined
        : isCardioEntry(entry)
          ? formatCardioLine(entry)
          : summaryOf(entry),
      pr: !isGroup && isPr(entry),
      volume: !isGroup && isCardioEntry(entry)
        ? undefined
        : formatVolume(entries.reduce((v, e) => v + rowVolumeOf(e), 0), unit, { label: true }),
      members: isGroup
        ? entries.map((e, i) => ({
            key: e.id ?? `m-${i}`,
            name: names[i],
            detail: summaryOf(e),
            pr: isPr(e),
          }))
        : undefined,
      onOpen: entries.every((e) => exerciseMap?.[e.exercise]) ? () => onOpenCompleted(index) : undefined,
      onRemove: () => removeCompleted(index),
    });
  });
  const inProgressRow = inProgress && {
    key: "in-progress",
    state: "inProgress",
    name: inProgressName || inProgress.name,
    detail: inProgressTarget
      ? `${inProgressSets.length}/${inProgressTarget} sets`
      : `${inProgressSets.length} ${inProgressSets.length === 1 ? "set" : "sets"}`,
    members: inProgressMembers?.map((m, i) => ({
      key: `m-${i}`,
      name: m.name,
      detail: m.sets.length
        ? formatSetSummary(m.sets.map((x) => x.reps), m.sets.map((x) => x.weight), m.sets.length, unit, m.weightUnit, { bodyweight: m.bodyweight, other: true })
        : "0 sets",
    })),
    ariaNote: inProgressSets.length ? undefined : "no sets yet",
    onOpen: onResume,
  };
  // Queued template exercises; a template superset (2+ queued members) is one card at its first member.
  const queuedRows = [];
  visibleQueue.forEach(({ item, index }) => {
    const groupId = item.superset_group;
    const group = groupId != null ? visibleQueue.filter((q) => q.item.superset_group === groupId) : [];
    if (group.length > 1) {
      if (group[0].index !== index) return; // a later member: already on its card
      queuedRows.push({
        key: item.id ?? `queued-${index}`,
        state: "queued",
        name: group.map((q) => q.item.exercise?.name || "Unknown Exercise").join(" · "),
        detail: `0/${group.reduce((n, q) => n + (q.item.target_sets || 0), 0)} sets`,
        members: group.map((q, i) => ({
          key: q.item.id ?? `qm-${i}`,
          name: q.item.exercise?.name || "Unknown Exercise",
          detail: `0/${q.item.target_sets} sets`,
        })),
        onOpen: () => onStartQueuedSuperset(group.map((q) => q.item)),
        onRemove: () => skipQueuedSuperset(group),
      });
      return;
    }
    queuedRows.push({
      key: item.id ?? `queued-${index}`,
      state: "queued",
      name: item.exercise?.name || "Unknown Exercise",
      // cardio from a template has no target (prefilled from last session when opened)
      detail: isCardio(item.exercise)
        ? "Cardio"
        : item.target_sets != null ? `0/${item.target_sets} sets` : "0 sets",
      onOpen: () => onStartQueued(item.exercise),
      onRemove: () => skipQueued(index),
    });
  });
  // A reopened completed exercise keeps its place in the list while in progress.
  const rows = [...doneRows];
  if (inProgressRow) {
    // inProgressIndex is a position among done exercises; a superset card holds several
    const after = rows.findIndex((r) => r.startIndex >= inProgressIndex);
    const at = inProgressIndex == null || after === -1 ? rows.length : after;
    rows.splice(at, 0, inProgressRow);
  }
  rows.push(...queuedRows);

  const doneCount = doneRows.length;
  const totalCount = rows.length;
  const totalSets = workoutExercises.reduce((n, e) => n + (e.sets || 0), 0) +
    (inProgress ? inProgressSets.length : 0);
  const volume = workoutExercises.reduce((v, e) => v + rowVolumeOf(e), 0) +
    (inProgress ? inProgressVolume : 0);
  // something to save: a logged set or a cardio entry
  const canFinish = totalSets > 0 || workoutExercises.some(isCardioEntry);
  const canSave = exercisesReady && (canFinish || editing);
  // Nothing left in a saved workout: it can only be deleted
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = () => (canFinish ? onFinish() : setConfirmDelete(true));
  const elapsed = formatElapsed(now - new Date(startedAt).getTime());
  const loggingSubtitle = totalCount
    ? `${elapsed} · ${doneCount}/${totalCount} done · ${formatVolume(volume, unit)} vol`
    : `${elapsed} · No exercises yet`;
  const subtitle = editing ? `${workoutName} · ${formatVolume(volume, unit)} vol` : loggingSubtitle;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar
        title={editing ? "Edit workout" : workoutName}
        onTitleChange={editing ? undefined : setWorkoutName}
        titleLabel="Workout name"
        titlePlaceholder={DEFAULT_WORKOUT_NAME}
        subtitle={subtitle}
        onBack={onBack}
        className={isSaving ? "pointer-events-none opacity-60" : undefined}
        right={
          <ActionMenu
            label="Workout actions"
            items={[{ label: editing ? "Discard changes" : "Discard workout", icon: Trash2Icon, onSelect: onDiscard, destructive: true }]}
          />
        }
      />

      <main
        className={`mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-4 py-4${isSaving ? " pointer-events-none opacity-60" : ""}`}
        aria-busy={isSaving || undefined}
      >
        {error && !isSaving && (
          <Alert ref={takeFocus} tabIndex={-1} variant="destructive" className="flex items-center gap-3">
            <AlertDescription className="flex-1">{error}</AlertDescription>
            <Button
              variant="outline"
              size="sm"
              className="h-11 shrink-0 rounded-xl"
              onClick={save}
              disabled={!canSave}
            >
              <RotateCcw className="h-4 w-4" />
              Retry
            </Button>
          </Alert>
        )}
        {conflict && !isSaving && (
          <Alert ref={takeFocus} tabIndex={-1} className="space-y-3">
            <AlertDescription>
              This workout was changed on another device. Your changes are still here, but can’t be saved over it.
            </AlertDescription>
            <Button variant="outline" className="h-auto min-h-[44px] whitespace-normal rounded-xl" onClick={onTakeNewest}>
              Use the newest version
            </Button>
          </Alert>
        )}
        <WorkoutExerciseList rows={rows} />
        <Button
          variant="outline"
          className="h-12 w-full rounded-xl"
          onClick={onAddExercise}
        >
          <Plus className="h-5 w-5" />
          Add exercise
        </Button>
      </main>

      <BottomActionBar
        primary={
          <Button
            className="h-12 rounded-xl text-base"
            onClick={save}
            disabled={isSaving || !canSave}
            aria-busy={isSaving || undefined}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                {editing ? "Saving…" : "Saving workout…"}
              </>
            ) : (
              editing ? "Save changes" : "Finish workout"
            )}
          </Button>
        }
      />

      <ConfirmSheet
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        icon={Trash2Icon}
        title="Delete workout?"
        description="There is nothing left in it. This can’t be undone."
        confirmLabel="Delete workout"
        cancelLabel="Keep editing"
        onConfirm={() => { setConfirmDelete(false); onDeleteWorkout(); }}
      />
      <CancelWorkoutDialog
        editing={editing}
        open={showCancelDialog}
        onOpenChange={setShowCancelDialog}
        onConfirm={onDiscardConfirm}
      />
    </div>
  );
}

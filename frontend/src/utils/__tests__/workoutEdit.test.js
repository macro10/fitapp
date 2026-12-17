import { continueFromSent, draftFromWorkout, editContents, editDraftId, hasEditChanges, withSent } from "../workoutEdit";
import { deleteDraft, getDraft, isDraftEmpty, latestResumableDraft, newDraft, pruneEmptyDrafts, saveDraft } from "../workoutDrafts";
import { STEPS } from "../../constants/workout";

const strength = (id, exercise, extra = {}) => ({
  id, exercise, sets: 2, reps_per_set: [10, 8], weights_per_set: [135, 140], weight_unit: "lb", superset_group: null,
  duration_sec: null, distance: null, distance_unit: null, body_weight_used: null, body_weight_used_unit: null, ...extra,
});
const cardio = (id, exercise, extra = {}) => ({
  ...strength(id, exercise), sets: 0, reps_per_set: [], weights_per_set: [], weight_unit: null, duration_sec: 1200, ...extra,
});
const workout = {
  id: 7,
  version: "v1",
  name: "Leg Workout",
  performed_exercises: [
    strength(11, 1),
    strength(12, 2, { weights_per_set: [60, 62.5], weight_unit: "kg" }),
    strength(13, 3, { weights_per_set: [0, 25], body_weight_used: 186, body_weight_used_unit: "lb" }),
    strength(14, 4, { superset_group: 2 }),
    strength(15, 5, { superset_group: 2 }),
    cardio(16, 6, { distance: 3.1, distance_unit: "mi" }),
    cardio(17, 7),
  ],
};

beforeEach(() => localStorage.clear());

describe("editing a saved workout", () => {
  test("an untouched draft sends back every row as it was", () => {
    const sets = { sets: 2, reps_per_set: [10, 8] };
    expect(editContents(draftFromWorkout(workout))).toEqual({
      name: "Leg Workout",
      version: "v1",
      performed_exercises: [
        { id: 11, exercise_id: 1, ...sets, weights_per_set: [135, 140], weight_unit: "lb", superset_group: null },
        { id: 12, exercise_id: 2, ...sets, weights_per_set: [60, 62.5], weight_unit: "kg", superset_group: null },
        { id: 13, exercise_id: 3, ...sets, weights_per_set: [0, 25], weight_unit: "lb", superset_group: null },
        { id: 14, exercise_id: 4, ...sets, weights_per_set: [135, 140], weight_unit: "lb", superset_group: 2 },
        { id: 15, exercise_id: 5, ...sets, weights_per_set: [135, 140], weight_unit: "lb", superset_group: 2 },
        { id: 16, exercise_id: 6, duration_sec: 1200, distance: 3.1, distance_unit: "mi" },
        { id: 17, exercise_id: 7, duration_sec: 1200, distance: null, distance_unit: null },
      ],
    });
  });

  test("the draft has its own id, keeps the name and the old weigh-in, and survives storage", () => {
    const draft = saveDraft(draftFromWorkout(workout));
    expect(draft).toMatchObject({ id: "edit-7", name: "Leg Workout", isCustomName: true, editing: { workoutId: 7, version: "v1" } });
    expect(draft.exercises[2]).toMatchObject({ row_id: 13, body_weight_used: 186, body_weight_used_unit: "lb" });
    expect(editContents(getDraft(editDraftId(7)))).toEqual(editContents(draftFromWorkout(workout)));
  });

  test("the exercise may come whole instead of as an id", () => {
    const whole = { ...workout, performed_exercises: [strength(11, { id: 1, name: "Squat" })] };
    expect(editContents(draftFromWorkout(whole)).performed_exercises[0].exercise_id).toBe(1);
  });

  test("an added row has no id, and a superset left with one member is plain", () => {
    const draft = draftFromWorkout(workout);
    const added = { id: "x", exercise: 9, sets: 1, reps_per_set: [5], weights_per_set: [100], weight_unit: "lb" };
    const rows = editContents({ ...draft, exercises: [...draft.exercises.filter((e) => e.row_id !== 15), added] }).performed_exercises;
    expect(rows.find((r) => r.id === 14).superset_group).toBeNull();
    expect(rows[rows.length - 1]).not.toHaveProperty("id");
  });

  describe("unsaved changes", () => {
    const draft = () => draftFromWorkout(workout);
    const reopened = (sets) => {
      const d = draft();
      const [entry, ...rest] = d.exercises;
      return { ...d, exercises: rest, current: {
        exercise: { id: 1 }, sets, weightUnit: "lb", step: STEPS.LOG_SETS, returnIndex: 0, returnEntry: entry } };
    };
    const same = [{ id: "a", reps: 10, weight: 135 }, { id: "b", reps: 8, weight: 140 }];

    test("none when nothing was touched, also with an exercise only opened", () => {
      expect(hasEditChanges(draft())).toBe(false);
      expect(hasEditChanges(reopened(same))).toBe(false);
    });
    test("a set changed in the open exercise, the name, a removed or a waiting exercise", () => {
      expect(hasEditChanges(reopened([same[0]]))).toBe(true);
      expect(hasEditChanges({ ...draft(), name: "Legs" })).toBe(true);
      expect(hasEditChanges({ ...draft(), exercises: [] })).toBe(true);
      expect(hasEditChanges({ ...draft(), queue: [{ id: "q", exercise: { id: 9 } }] })).toBe(true);
    });
    test("a superset only opened is no change", () => {
      const d = draft();
      const entries = d.exercises.slice(3, 5);
      const members = entries.map((e) => ({ exercise: { id: e.exercise }, sets: same, weightUnit: "lb" }));
      expect(hasEditChanges({ ...d, exercises: d.exercises.filter((e) => !entries.includes(e)),
        current: { ...members[0], step: STEPS.LOG_SETS, members, active: 0, returnIndex: 3, returnEntry: entries } })).toBe(false);
    });
  });

  test("is no workout in progress, and cleaning those up leaves it alone", () => {
    saveDraft({ ...draftFromWorkout(workout), exercises: [], name: "Untitled Workout" });
    saveDraft(newDraft("empty"));
    expect(isDraftEmpty(getDraft("edit-7"))).toBe(false);
    expect(latestResumableDraft()).toBeNull();
    expect(pruneEmptyDrafts()).toEqual([]);
    expect(getDraft("edit-7")).not.toBeNull();
    expect(getDraft("empty")).toBeNull();
    deleteDraft("edit-7");
    expect(getDraft("edit-7")).toBeNull();
  });
});

describe("an earlier save whose answer got lost", () => {
  const draft = draftFromWorkout(workout);
  const [first, ...others] = draft.exercises;
  const { row_id, body_weight_used, body_weight_used_unit, ...added } = { ...first, id: "added", exercise: 9 };
  const sent = withSent({ ...draft, exercises: [first, added, ...others] }, [first, added, ...others]);
  // as the server saves it: new ids from the first new row on
  const [row, ...rows] = workout.performed_exercises;
  const saved = {
    ...workout, version: "v2",
    performed_exercises: [row, strength(21, 9), ...rows.map((r, i) => ({ ...r, id: 22 + i }))],
  };
  const idsOf = (d) => d.exercises.map((e) => e.row_id);

  test("the draft goes on from it, with its row ids", () => {
    const next = continueFromSent(sent, saved);
    expect(idsOf(next)).toEqual([11, 21, 22, 23, 24, 25, 26, 27]);
    expect(next.editing).toMatchObject({ version: "v2", sent: [] });
    expect(hasEditChanges(next)).toBe(false);
  });

  test("changes made since stay: removed, moved, logged anew, put back", () => {
    const [a, b, c, d] = sent.exercises;
    const back = { ...first, id: "back", row_id: 99, body_weight_used: 180 }; // not in that save
    const next = continueFromSent({ ...sent, exercises: [d, { ...c, id: "anew", reps_per_set: [1, 1] }, b, back] }, saved);
    expect(a.row_id).toBe(11);
    expect(idsOf(next)).toEqual([23, 22, 21, undefined]);
    expect(next.exercises[0]).toMatchObject({ body_weight_used: 186, body_weight_used_unit: "lb" });
    expect(next.exercises[1].reps_per_set).toEqual([1, 1]);
    expect(next.exercises[3].body_weight_used).toBeUndefined();
  });

  test("also an earlier one than the last; the same contents are kept once", () => {
    const again = withSent(withSent(sent, sent.exercises), [first]);
    expect(again.editing.sent).toHaveLength(2);
    expect(continueFromSent(again, saved).editing.version).toBe("v2");
  });

  test("anything else was changed elsewhere", () => {
    expect(continueFromSent(sent, { ...saved, name: "Other" })).toBeNull();
    expect(continueFromSent(sent, { ...saved, performed_exercises: saved.performed_exercises.slice(1) })).toBeNull();
    expect(continueFromSent(draft, { ...workout, version: "v2" })).toBeNull();
  });
});

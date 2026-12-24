// Back inside a workout: logger screens are URLs (docs/adr/0009).
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import { STEPS } from "../../../constants/workout";
import { DRAFTS_CHANGED_EVENT, listDrafts, newDraft, saveDraft } from "../../../utils/workoutDrafts";
import LeaveSummary from "../../LeaveSummary";
import { Toaster } from "../../ui/toaster";
import WorkoutDetailPage from "../../WorkoutDetailPage";
import ExerciseSelectorPage from "../ExerciseSelectorPage";
import FinishSummaryPage from "../FinishSummaryPage";
import WorkoutLoggerPage from "../WorkoutLoggerPage";

import { NavigationProvider } from '../../../contexts/NavigationContext';
import { bumpWeight } from '../../../testUtils/loggerMore';
const mockBench = { id: 1, name: "Bench Press", muscle_group: "chest", category: "strength", has_how_to: true };
const mockRow = { id: 2, name: "Barbell Row", muscle_group: "back", category: "strength", has_how_to: true };
const mockRun = { id: 3, name: "Treadmill", muscle_group: "legs", category: "cardio", has_how_to: true };

const mockWorkout = {
  id: 7, name: "Chest Workout", date: "2026-12-05T18:00:00Z", workout_day: "2026-12-05", total_volume: 800,
  performed_exercises: [
    { id: 70, exercise: mockBench, sets: 1, reps_per_set: [8], weights_per_set: [100], weight_unit: "lb" },
  ],
};
const mockTemplate = { id: 1, name: "Push day", exercises: [{ exercise: mockBench, order: 0, target_sets: 3 }] };
const mockCreate = jest.fn();
jest.mock("../../../api", () => ({
  getBodyWeightEntries: () => Promise.resolve([]),
  createWorkoutWithExercises: (...args) => mockCreate(...args),
  getWorkoutDetail: () => Promise.resolve(mockWorkout),
  getCrewDay: () => Promise.resolve(null),
  getExerciseRecords: () => Promise.resolve({ best_e1rm: null, prs: [], series: [], series_unit: "lb" }),
  getTemplates: () => Promise.resolve([mockTemplate]),
  getExercise: (id) => Promise.resolve({ id, instructions: [`Step of ${id}`], images: [] }),
}));
jest.mock("../../../contexts/AuthContext", () => {
  const auth = { user: { id: 1 } };
  return { useAuth: () => auth };
});
jest.mock("../../../contexts/WorkoutContext", () => {
  const workouts = { workouts: [], upsertWorkout: () => {}, wasDeleted: () => false };
  return { useWorkouts: () => workouts };
});
jest.mock("../../../contexts/ExerciseContext", () => {
  let value;
  return {
    useExercises: () => {
      value = value || {
        exercises: [mockBench, mockRow, mockRun],
        exerciseMap: { 1: mockBench, 2: mockRow, 3: mockRun },
        loadExercises: () => Promise.resolve(),
        setExercises: () => {},
      };
      return value;
    },
  };
});
jest.mock("../../../hooks/useExerciseRecency", () => {
  const recency = { lastCompletedMap: {}, lastDayMap: {} };
  return { __esModule: true, default: () => recency };
});
jest.mock("../../../hooks/useExerciseHistory", () => ({
  __esModule: true,
  default: () => ({ getExerciseDefaults: () => ({ defaultReps: "10", defaultWeight: "45" }) }),
}));
jest.mock("../../../hooks/useExerciseSessionHistory", () => {
  const history = { sessions: [], loading: false, error: null };
  return { __esModule: true, default: () => history, formatLastSession: () => null };
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const swipeBack = async () => {
  act(() => { window.history.back(); });
  await settle();
};
const click = async (element) => {
  fireEvent.click(element);
  await settle();
};
const button = (name) => screen.getByRole("button", { name });

function Home() {
  const navigate = useNavigate();
  return (
    <>
      <p>Home tab</p>
      <button type="button" onClick={() => navigate("/analytics", { state: { fromHome: true } })}>Progress</button>
    </>
  );
}

function Tab() {
  const navigate = useNavigate();
  return (
    <>
      <p>Progress tab</p>
      <button type="button" onClick={() => navigate("/workout/exercise-selector")}>Start</button>
      <button type="button" onClick={() => navigate("/log/d1")}>Resume</button>
      <button type="button" onClick={() => navigate("/workouts/7")}>Old workout</button>
    </>
  );
}

const renderApp = async () => {
  render(
    <BrowserRouter><NavigationProvider seed={false}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/analytics" element={<Tab />} />
          <Route path="/workout/exercise-selector" element={<ExerciseSelectorPage />} />
          <Route path="/log/:draftId" element={<WorkoutLoggerPage />} />
          <Route path="/log/:draftId/add" element={<ExerciseSelectorPage />} />
          <Route path="/log/:draftId/exercise/:itemKey" element={<WorkoutLoggerPage />} />
          <Route path="/exercises/:id" element={<p>Exercise page</p>} />
          <Route path="/workouts/:id" element={<WorkoutDetailPage />} />
          <Route path="/workouts/:id/summary" element={<FinishSummaryPage />} />
        </Routes>
        <LeaveSummary />
      <Toaster />
    </NavigationProvider></BrowserRouter>
  );
  await settle();
};
const onTab = () => screen.queryByText("Progress tab") !== null;
const onHome = () => screen.queryByText("Home tab") !== null;
const onWorkout = () => /^\/log\/[^/]+$/.test(window.location.pathname)
  && screen.queryByRole("button", { name: /add exercise/i }) !== null;
const onExercise = () => /^\/log\/[^/]+\/exercise\/[^/]+$/.test(window.location.pathname)
  && screen.queryByRole("button", { name: /log set/i }) !== null;
const onCardio = () => /^\/log\/[^/]+\/exercise\/[^/]+$/.test(window.location.pathname)
  && screen.queryByRole("button", { name: /log set/i }) === null;
const onAdd = () => /^\/log\/[^/]+\/add$/.test(window.location.pathname);
const pick = async (name) => {
  await click(button("Start"));
  await click(screen.getByText(name));
};
const resume = async (draft) => {
  saveDraft({ ...newDraft("d1"), ...draft });
  await click(button("Resume"));
};

// Decision (b): resume lands on the workout; the in-progress row's Continue (when there is one) reopens the exercise.
const continueRow = async () => {
  const row = screen.queryByRole("button", { name: /^continue /i });
  if (row) await click(row);
};
// The page opened from outside the app, with nothing of the app below it
const openDirectly = async (path) => {
  cleanup();
  window.history.pushState(null, "", path);
  await renderApp();
};
const reload = async () => {
  cleanup();
  await renderApp();
};
// Steps of the app below the current one
const stepsBelow = () => window.history.state.idx;

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState(null, "", "/analytics");
  await renderApp();
});

const benchDoneEntry = { id: "e1", exercise: 1, sets: 1, reps_per_set: [8], weights_per_set: [100], weight_unit: "lb" };

const ways = [
  ["swipe", swipeBack],
  ["arrow", () => click(button(/back/i))],
];

describe.each(ways)("leaving an open exercise by %s", (_way, back) => {
  test("without sets keeps it in the workout, and the next back is the tab", async () => {
    await pick("Bench Press");
    expect(onExercise()).toBe(true);
    await back();
    expect(onWorkout()).toBe(true);
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
    await swipeBack();
    expect(onTab()).toBe(true);
    expect(listDrafts()[0].queue.map((q) => q.exercise.id)).toEqual([1]);
  });

  test("with sets keeps them in progress; opening it again adds one step", async () => {
    await pick("Bench Press");
    await click(button(/log set/i));
    await back();
    expect(onWorkout()).toBe(true);
    expect(listDrafts()[0].current.sets).toHaveLength(1);
    await click(screen.getByText("Bench Press"));
    expect(onExercise()).toBe(true);
    await back();
    expect(onWorkout()).toBe(true);
    await swipeBack();
    expect(onTab()).toBe(true);
  });

  test("a done exercise reopened from the workout goes back to the workout, then the tab", async () => {
    await pick("Bench Press");
    await click(button(/log set/i));
    await click(button(/^done$/i));
    expect(onWorkout()).toBe(true);
    const workoutStep = stepsBelow();
    await click(screen.getByText("Bench Press"));
    expect(onExercise()).toBe(true);
    expect(stepsBelow()).toBe(workoutStep + 1);
    await back();
    expect(onWorkout()).toBe(true);
    expect(stepsBelow()).toBe(workoutStep);
    await swipeBack();
    expect(onTab()).toBe(true);
  });

  test("keeps a new cardio exercise", async () => {
    await pick("Treadmill");
    expect(onCardio()).toBe(true);
    await back();
    expect(onWorkout()).toBe(true);
    expect(screen.getByText("Treadmill")).toBeInTheDocument();
  });

  const typeDuration = async (text) => {
    await click(button("Type duration"));
    const input = screen.getByPlaceholderText("mm:ss");
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: "Enter" });
    if (input.isConnected) fireEvent.blur(input);
    await settle();
  };
  const forward = async () => {
    act(() => window.history.forward());
    await settle();
  };

  test("keeps a typed cardio duration after back, when its row is opened again", async () => {
    await pick("Treadmill");
    await typeDuration("25:00");
    expect(screen.getByTestId("duration-value")).toHaveTextContent("25:00");
    await back();
    expect(onWorkout()).toBe(true);
    await click(screen.getByText("Treadmill"));
    expect(onCardio()).toBe(true);
    expect(screen.getByTestId("duration-value")).toHaveTextContent("25:00");
  });

  test("forward after back opens the cardio screen again, with what was typed", async () => {
    await pick("Treadmill");
    await typeDuration("25:00");
    await back();
    expect(onWorkout()).toBe(true);
    await forward();
    expect(onCardio()).toBe(true);
    expect(screen.getByTestId("duration-value")).toHaveTextContent("25:00");
  });

  test("forward after back opens the strength exercise again, with its sets", async () => {
    await pick("Bench Press");
    await click(button(/log set/i));
    await back();
    expect(onWorkout()).toBe(true);
    await forward();
    expect(onExercise()).toBe(true);
    expect(button(/log set 2/i)).toBeInTheDocument();
  });

  test("puts a reopened exercise back, also when all its sets were deleted", async () => {
    const entry = { id: "e1", exercise: 1, sets: 1, reps_per_set: [8], weights_per_set: [100], weight_unit: "lb" };
    await resume({
      current: { exercise: mockBench, sets: [], step: STEPS.LOG_SETS, returnIndex: 0, returnEntry: entry },
    });
    expect(onWorkout()).toBe(true);
    await click(screen.getByText("Bench Press"));
    expect(onExercise()).toBe(true);
    await back();
    expect(onWorkout()).toBe(true);
    expect(listDrafts()[0].exercises).toEqual([entry]);
    expect(listDrafts()[0].queue).toEqual([]);
  });

  test("keeps a superset without sets together", async () => {
    const members = [mockBench, mockRow].map((exercise) => ({ exercise, sets: [], targetSets: null }));
    await resume({
      current: { exercise: mockBench, sets: [], step: STEPS.LOG_SETS, members, active: 0, lastLogged: null },
    });
    expect(onWorkout()).toBe(true);
    await click(screen.getAllByText("Bench Press")[0]);
    expect(onExercise()).toBe(true);
    await back();
    expect(onWorkout()).toBe(true);
    const { queue } = listDrafts()[0];
    expect(queue.map((q) => q.exercise.id)).toEqual([1, 2]);
    expect(queue[0].superset_group).toBe(1);
    expect(queue[1].superset_group).toBe(1);
  });
});

test("a reload with an exercise open keeps it, and back still goes to the workout, then the tab", async () => {
  await pick("Bench Press");
  cleanup();
  await renderApp();
  expect(onExercise()).toBe(true);
  await swipeBack();
  expect(onWorkout()).toBe(true);
  await swipeBack();
  expect(onTab()).toBe(true);
});

test("resuming with an exercise open lands on the workout; opening it adds one step", async () => {
  await resume({ current: { exercise: mockBench, sets: [{ id: "s1", reps: 8, weight: 100 }], step: STEPS.LOG_SETS } });
  expect(onWorkout()).toBe(true);
  expect(listDrafts()[0].current.sets).toHaveLength(1);
  await click(screen.getByText("Bench Press"));
  expect(window.location.pathname).toBe("/log/d1/exercise/1");
  expect(onExercise()).toBe(true);
  await swipeBack();
  expect(onWorkout()).toBe(true);
  await swipeBack();
  expect(onTab()).toBe(true);
});

test("an exercise link opened directly has the workout below it", async () => {
  saveDraft({ ...newDraft("d1"), current: { exercise: mockBench, sets: [], step: STEPS.LOG_SETS } });
  await openDirectly("/log/d1/exercise/1");
  expect(onExercise()).toBe(true);
  await click(button(/back/i));
  expect(onWorkout()).toBe(true);
  expect(listDrafts()[0].queue.map((q) => q.exercise.id)).toEqual([1]);
  await click(button(/back/i));
  expect(onHome()).toBe(true);
});

test("an exercise link that is not open in the draft shows the workout", async () => {
  saveDraft({ ...newDraft("d1"), exercises: [benchDoneEntry] });
  await openDirectly("/log/d1/exercise/2");
  expect(onWorkout()).toBe(true);
  expect(window.location.pathname).toBe("/log/d1");
});

test("Done takes the step away", async () => {
  await pick("Bench Press");
  await click(button(/log set/i));
  await click(button(/^done/i));
  expect(onWorkout()).toBe(true);
  await swipeBack();
  expect(onTab()).toBe(true);
});

test("back from the exercise page returns to the open exercise with its sets", async () => {
  await pick("Bench Press");
  await click(button(/log set/i));
  await click(screen.getByText("Bench Press"));
  expect(screen.getByText("Exercise page")).toBeInTheDocument();
  await swipeBack();
  expect(onExercise()).toBe(true);
  expect(listDrafts()[0].current.sets).toHaveLength(1);
  await swipeBack();
  expect(onWorkout()).toBe(true);
});

test("back from the selector without a pick leaves no draft", async () => {
  await click(button("Start"));
  await swipeBack();
  expect(onTab()).toBe(true);
  expect(listDrafts()).toEqual([]);
});

const benchDone = { id: "e1", exercise: 1, sets: 1, reps_per_set: [8], weights_per_set: [100], weight_unit: "lb" };
const benchInProgress = {
  exercise: mockBench, sets: [{ id: "s1", reps: 8, weight: 100 }], step: STEPS.SELECT_EXERCISE, weightUnit: "lb",
};
const addExercise = async () => {
  await click(button(/add exercise/i));
  expect(onAdd()).toBe(true);
};

// Risk (ticket 06): the selector outside a workout replaces itself with the workout and pushes the exercise.
describe("a pick from the selector outside a workout", () => {
  const browserBack = async () => {
    await act(async () => { window.history.back(); });
    await settle();
  };
  test("opens the exercise; back goes to the workout, then the start tab", async () => {
    await pick("Bench Press");
    expect(onExercise()).toBe(true);
    await browserBack();
    expect(onWorkout()).toBe(true);
    await browserBack();
    expect(onTab()).toBe(true);
  });
});

describe("leaving the workout", () => {
  test.each(ways)("by %s goes to the tab it was started from", async (_way, back) => {
    await resume({ exercises: [benchDone] });
    await back();
    expect(onTab()).toBe(true);
    expect(stepsBelow()).toBe(0);
    expect(listDrafts()).toHaveLength(1);
  });

  test("by arrow goes Home when nothing is below it, also after a reload", async () => {
    saveDraft({ ...newDraft("d1"), exercises: [benchDone] });
    await openDirectly("/log/d1");
    await reload();
    await click(button(/back/i));
    expect(onHome()).toBe(true);
    expect(stepsBelow()).toBe(0);
  });
});

test("a template pick puts the workout in the selector's place", async () => {
  await click(button("Start"));
  await click(screen.getByRole("tab", { name: "Templates" }));
  await click(screen.getByText("Push day"));
  expect(onWorkout()).toBe(true);
  expect(listDrafts()[0].queue.map((q) => q.exercise.id)).toEqual([1]);
  await swipeBack();
  expect(onTab()).toBe(true);
});

test("Repeat puts the new workout in the old one's place", async () => {
  await click(button("Old workout"));
  await click(button(/repeat workout/i));
  expect(onWorkout()).toBe(true);
  await swipeBack();
  expect(onTab()).toBe(true);
});

describe("adding an exercise inside a workout", () => {
  test("a pick takes the selector off the stack", async () => {
    await resume({ exercises: [benchDone] });
    await addExercise();
    await click(screen.getByText("Barbell Row"));
    expect(onExercise()).toBe(true);
    await swipeBack();
    expect(onWorkout()).toBe(true);
    expect(screen.getByText("Barbell Row")).toBeInTheDocument();
    await swipeBack();
    expect(onTab()).toBe(true);
  });

  test("a double tap picks once", async () => {
    await resume({ exercises: [benchDone] });
    await addExercise();
    const row = screen.getByText("Barbell Row");
    fireEvent.click(row);
    await click(row);
    expect(onExercise()).toBe(true);
    expect(stepsBelow()).toBe(2);
  });

  test("back without a pick changes nothing", async () => {
    await resume({ exercises: [benchDone], current: benchInProgress });
    const { updatedAt: before, ...draft } = listDrafts()[0];
    await addExercise();
    await swipeBack();
    expect(onWorkout()).toBe(true);
    const { updatedAt: after, ...same } = listDrafts()[0];
    expect(same).toEqual(draft);
    await swipeBack();
    expect(onTab()).toBe(true);
  });

  test("back without a pick returns to a workout that is still empty", async () => {
    await resume({});
    await addExercise();
    await swipeBack();
    expect(onWorkout()).toBe(true);
    await swipeBack();
    expect(onTab()).toBe(true);
    expect(listDrafts()).toEqual([]);
  });

  test("a pick that was not opened yet when the app was killed is opened once", async () => {
    await resume({ current: benchInProgress, pick: { exercise: mockRow, superset: false } });
    const opened = () => {
      const [draft] = listDrafts();
      expect(draft.pick).toBeUndefined();
      expect(draft.exercises.map((e) => e.exercise)).toEqual([1]);
      expect(draft.current.exercise.id).toBe(2);
    };
    opened();
    expect(onWorkout()).toBe(true);
    await reload();
    opened();
    expect(onWorkout()).toBe(true);
  });

  test("a kill at any moment neither loses the pick nor saves the open exercise twice", async () => {
    await resume({ current: benchInProgress });
    await addExercise();
    const stored = [];
    const store = () => stored.push(listDrafts()[0]);
    window.addEventListener(DRAFTS_CHANGED_EVENT, store);
    await click(screen.getByText("Barbell Row"));
    window.removeEventListener(DRAFTS_CHANGED_EVENT, store);
    expect(stored[0].pick.exercise.id).toBe(2);
    stored.forEach(({ pick: waiting, exercises, current }) => {
      expect([exercises.length, current.exercise.id]).toEqual(waiting ? [0, 1] : [1, 2]);
    });
  });
});

describe("adding a superset partner", () => {
  const open = { ...benchInProgress, step: STEPS.LOG_SETS };
  const membersOf = ({ current }) => (current.members || [current]).map((m) => m.exercise.id);

  test("a pick joins the open exercise and takes the selector off the stack", async () => {
    await resume({ current: open });
    await click(screen.getByText("Bench Press"));
    await click(button("More"));
    await click(button(/superset/i));
    expect(onAdd()).toBe(true);
    await click(screen.getByText("Barbell Row"));
    expect(onExercise()).toBe(true);
    expect(membersOf(listDrafts()[0])).toEqual([1, 2]);
    await swipeBack();
    expect(onWorkout()).toBe(true);
    await swipeBack();
    expect(onTab()).toBe(true);
  });

  test("back without a pick returns to the same exercise", async () => {
    await resume({ current: open });
    await click(screen.getByText("Bench Press"));
    await click(button("More"));
    await click(button(/superset/i));
    expect(onAdd()).toBe(true);
    await swipeBack();
    expect(onExercise()).toBe(true);
    expect(membersOf(listDrafts()[0])).toEqual([1]);
    expect(listDrafts()[0].current.sets).toHaveLength(1);
  });
});

describe("ending the workout", () => {
  const goForward = async () => {
    act(() => { window.history.forward(); });
    await settle();
  };
  const finish = () => click(button(/finish workout/i));

  test("cancel goes to its tab, and forward into it goes Home without a new draft", async () => {
    await resume({ exercises: [benchDone] });
    await click(button("Workout actions"));
    await click(screen.getByText("Discard workout"));
    await click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /discard/i }));
    expect(onTab()).toBe(true);
    expect(stepsBelow()).toBe(0);
    await goForward();
    expect(onHome()).toBe(true);
    expect(listDrafts()).toEqual([]);
  });

  test("finishing puts the summary in its place", async () => {
    mockCreate.mockResolvedValue({ id: 7 });
    await resume({ exercises: [benchDone] });
    await finish();
    expect(button(/^done/i)).toBeInTheDocument();
    expect(stepsBelow()).toBe(1);
    expect(listDrafts()).toEqual([]);
  });

  describe("leaving the summary by swipe goes Home", () => {
    beforeEach(() => { mockCreate.mockResolvedValue({ id: 7 }); });

    test("when the workout was started from another tab", async () => {
      await resume({ exercises: [benchDone] });
      await finish();
      await swipeBack();
      await settle();
      expect(onHome()).toBe(true);
      expect(stepsBelow()).toBe(0);
    });

    test("when Home is below that tab", async () => {
      await openDirectly("/");
      await click(button("Progress"));
      await resume({ exercises: [benchDone] });
      await finish();
      await swipeBack();
      await settle();
      expect(onHome()).toBe(true);
      expect(stepsBelow()).toBe(0);
    });
  });

  describe("Done goes back to the start tab", () => {
    beforeEach(() => { mockCreate.mockResolvedValue({ id: 7 }); });
    const done = async () => { await click(button(/^done/i)); await settle(); };

    test("Done from another tab", async () => {
      await resume({ exercises: [benchDone] });
      await finish();
      await done();
      expect(onTab()).toBe(true);
      expect(stepsBelow()).toBe(0);
    });

    test("Done from another tab with Home below it", async () => {
      await openDirectly("/");
      await click(button("Progress"));
      await resume({ exercises: [benchDone] });
      await finish();
      await done();
      expect(onTab()).toBe(true);
      expect(stepsBelow()).toBe(1);
    });

    test("Done after the workout was left and resumed from another tab", async () => {
      await resume({ exercises: [benchDone], startTab: "/" });
      await finish();
      await done();
      expect(onHome()).toBe(true);
      expect(stepsBelow()).toBe(1); // Home is not below: it replaces the summary
      await swipeBack();
      await settle();
      expect(onTab()).toBe(true); // the step below is the tab, not the summary or the logger
    });
  });

  test("Done goes Home when nothing is below the summary", async () => {
    mockCreate.mockResolvedValue({ id: 7 });
    saveDraft({ ...newDraft("d1"), exercises: [benchDone] });
    sessionStorage.clear(); // no tab seen this session
    await openDirectly("/log/d1");
    await finish();
    await click(button(/^done/i));
    expect(onHome()).toBe(true);
  });

  test("a save that ends after the user has left doesn't move them", async () => {
    let saved;
    mockCreate.mockReturnValue(new Promise((resolve) => { saved = resolve; }));
    await resume({ exercises: [benchDone] });
    await finish();
    await swipeBack();
    saved({ id: 7 });
    await settle();
    expect(onTab()).toBe(true);
    expect(listDrafts()).toEqual([]);
  });

  describe("left while it is being saved, then opened again", () => {
    let answer;
    beforeEach(async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      mockCreate.mockImplementation(() => new Promise((resolve, reject) => { answer = { resolve, reject }; }));
      await resume({ exercises: [benchDone], queue: [{ id: "q", exercise: mockRow, target_sets: 2 }] });
      await finish();
      await swipeBack();
      await click(button("Resume"));
    });

    afterEach(() => act(async () => { answer.reject(new Error("test over")); })); // saves outlive the screen

    test("it shows the save under way and can't be finished twice", async () => {
      fireEvent.click(screen.getByRole("button", { name: /saving/i }));
      fireEvent.click(screen.getByText("Barbell Row"));
      await settle();
      expect(onExercise()).toBe(false);
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    test("once saved it goes to the summary and the draft is gone", async () => {
      await act(async () => { answer.resolve({ id: 7 }); });
      await settle();
      expect(window.location.pathname).toBe("/workouts/7/summary");
      expect(listDrafts()).toEqual([]);
    });

    test("if saving fails it can be finished again, once", async () => {
      await act(async () => { answer.reject(new Error("offline")); });
      await settle();
      expect(listDrafts()).toHaveLength(1);
      mockCreate.mockResolvedValue({ id: 7 });
      await click(screen.getAllByRole("button", { name: /finish workout|try again|retry/i })[0]);
      expect(mockCreate).toHaveBeenCalledTimes(2);
      expect(window.location.pathname).toBe("/workouts/7/summary");
    });
  });

  test("the Undo of an exercise left empty ends with the workout screen", async () => {
    await resume({
      exercises: [{ ...benchDone, id: "e2", exercise: 2 }],
      current: { exercise: mockBench, sets: [], step: STEPS.LOG_SETS, targetSets: null, returnIndex: 0, returnEntry: benchDone },
    });
    await continueRow();
    await click(button(/^done/i));
    expect(screen.getAllByText(/Bench Press removed/)[0]).toBeInTheDocument();
    await swipeBack();
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
  });

  test("forward from the summary into the finished workout's selector goes Home", async () => {
    mockCreate.mockResolvedValue({ id: 7 });
    await resume({ exercises: [benchDone] });
    await click(button(/add exercise/i));
    await swipeBack();
    await finish();
    expect(window.location.pathname).toBe("/workouts/7/summary");
    await goForward();
    expect(onHome()).toBe(true);
    expect(listDrafts()).toEqual([]);
  });

  test("a failed finish keeps everything", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    mockCreate.mockRejectedValue(new Error("offline"));
    await resume({ exercises: [benchDone] });
    await finish();
    expect(onWorkout()).toBe(true);
    expect(button(/retry/i)).toBeInTheDocument();
    await swipeBack();
    expect(onTab()).toBe(true);
    expect(listDrafts()[0].exercises).toEqual([benchDone]);
  });
});

describe("the How to sheet", () => {
  // ADR 0009: an overlay is not a back step. Closing it keeps everything; back leaves the step with it closed.
  const sheet = () => screen.queryByRole("dialog", { name: "How to" });
  const closings = [
    ["its close button", () => click(button("Close"))],
    ["Escape", async () => { await act(async () => { fireEvent.keyDown(sheet(), { key: "Escape" }); }); }],
  ];

  test.each(closings)("closed by %s leaves sets, wheels and rest timer as they were", async (_way, close) => {
    const sets = [{ id: "s1", reps: 8, weight: 100 }];
    await resume({ current: { exercise: mockBench, sets, step: STEPS.LOG_SETS }, restTimerStart: Date.now() - 60000 });
    await continueRow(); // decision (b): resume lands on the workout
    bumpWeight(5);
    const weight = screen.getByTestId("weight-value").textContent;
    const { restTimerStart } = listDrafts()[0];
    const below = stepsBelow();

    await click(button("How to"));
    expect(sheet()).toBeInTheDocument();
    expect(stepsBelow()).toBe(below); // opening it adds no back step
    await close();

    expect(sheet()).toBeNull();
    expect(onExercise()).toBe(true);
    expect(stepsBelow()).toBe(below);
    expect(screen.getByTestId("weight-value")).toHaveTextContent(weight);
    expect(screen.getAllByTestId("logged-set")).toHaveLength(1);
    expect(listDrafts()[0].current.sets).toEqual(sets);
    expect(listDrafts()[0].restTimerStart).toBe(restTimerStart);
  });

  test("back with it open leaves the exercise screen, and it stays closed", async () => {
    const sets = [{ id: "s1", reps: 8, weight: 100 }];
    await resume({ current: { exercise: mockBench, sets, step: STEPS.LOG_SETS } });
    await continueRow(); // decision (b): resume lands on the workout
    await click(button("How to"));
    expect(sheet()).toBeInTheDocument();

    await swipeBack();

    expect(onExercise()).toBe(false);
    expect(sheet()).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("each superset member opens its own", async () => {
    const members = [mockBench, mockRow].map((exercise) => ({ exercise, sets: [], targetSets: null }));
    await resume({
      current: { exercise: mockBench, sets: [], step: STEPS.LOG_SETS, members, active: 0, lastLogged: null },
    });
    await continueRow(); // decision (b): resume lands on the workout
    await click(button("How to"));
    expect(within(sheet()).getByText("Bench Press")).toBeInTheDocument();
    await click(button("Close"));
    expect(onExercise()).toBe(true);
    await click(button("Log set 1")); // goes on to the next member
    await click(button("How to"));
    expect(within(sheet()).getByText("Barbell Row")).toBeInTheDocument();
  });

  test("is there for cardio too, and keeps what was entered", async () => {
    await pick("Treadmill");
    const form = screen.getByTestId("cardio-form").textContent;
    await click(button("How to"));
    expect(sheet()).toBeInTheDocument();
    await click(button("Close"));
    expect(sheet()).toBeNull();
    expect(screen.getByTestId("cardio-form")).toHaveTextContent(form, { normalizeWhitespace: false });
  });
});

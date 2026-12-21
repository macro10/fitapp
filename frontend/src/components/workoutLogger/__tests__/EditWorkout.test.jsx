// Editing a saved workout, from its page through the logger and back (utils/workoutEdit.js).
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as api from "../../../api";
import { WorkoutProvider } from "../../../contexts/WorkoutContext";
import { clearKept } from "../../../utils/keptPages";
import { getDraft, saveDraft } from "../../../utils/workoutDrafts";
import { startEdit } from "../../../utils/workoutEdit";
import WorkoutDetailPage from "../../WorkoutDetailPage";
import WorkoutLoggerPage from "../WorkoutLoggerPage";

import { loggerRoutes } from "../../../testUtils/loggerRoutes";
import { NavigationProvider } from '../../../contexts/NavigationContext';
const tokenOf = (id) => `x.${btoa(JSON.stringify({ user_id: id }))}.x`;
const mockAuth = { user: null };
const mockList = [
  { id: 1, name: "Bench Press", muscle_group: "chest" },
  { id: 2, name: "Curl", muscle_group: "arms" },
  { id: 3, name: "Pushdown", muscle_group: "arms" },
  { id: 4, name: "Running", muscle_group: "legs", category: "cardio" },
  { id: 5, name: "Pull Up", muscle_group: "back", body_weight_share: 100 },
];
const mockExercises = {
  exercises: mockList,
  exerciseMap: Object.fromEntries(mockList.map((e) => [e.id, e])),
  loadExercises: () => Promise.resolve(),
};
jest.mock("../../../api");
jest.mock("../../../contexts/AuthContext", () => ({ useAuth: () => mockAuth }));
jest.mock("../../../contexts/ExerciseContext", () => ({ useExercises: () => mockExercises }));

const workout = {
  id: 5, name: "Push day", date: "2026-12-01T10:00:00Z", workout_day: "2026-12-01", total_volume: 1000, version: "v1",
  performed_exercises: [{
    id: 50, exercise: mockExercises.exercises[0], sets: 2, reps_per_set: [5, 5], weights_per_set: [100, 100],
    weight_unit: "lb", superset_group: null, duration_sec: null, distance: null, distance_unit: null,
    body_weight_used: null, body_weight_used_unit: null,
  }],
};
const [bench] = workout.performed_exercises;
const full = {
  ...workout,
  performed_exercises: [
    bench,
    { ...bench, id: 51, exercise: mockList[1], superset_group: 2, weights_per_set: [30, 35] },
    { ...bench, id: 52, exercise: mockList[2], superset_group: 2, weights_per_set: [20, 22.5], weight_unit: "kg" },
    { ...bench, id: 53, exercise: mockList[3], sets: 0, reps_per_set: [], weights_per_set: [], weight_unit: null,
      duration_sec: 1230, distance: "3.10", distance_unit: "km" },
    { ...bench, id: 54, exercise: mockList[4], weights_per_set: [0, 25], body_weight_used: "186.0", body_weight_used_unit: "lb" },
  ],
};

const open = (...pages) => render(
  <MemoryRouter initialEntries={pages}><NavigationProvider seed={false}>
    <WorkoutProvider>
      <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/feed" element={<p>Feed page</p>} />
        <Route path="/workouts/:id" element={<WorkoutDetailPage />} />
        {loggerRoutes()}
      </Routes>
    </WorkoutProvider>
  </NavigationProvider></MemoryRouter>
);
const press = async (name, role = "button") => {
  const button = await screen.findByRole(role, { name });
  await act(async () => { fireEvent.click(button); });
};
const removeBench = async () => {
  await press("Bench Press actions");
  await press("Remove exercise", "menuitem");
};
const serve = (saved) => {
  api.getWorkoutSummaries.mockResolvedValue([saved]);
  api.getWorkoutDetail.mockResolvedValue(saved);
};
const edit = async () => {
  open("/", "/feed", "/workouts/5");
  await press("More actions");
  await press("Edit workout", "menuitem");
  await screen.findByRole("button", { name: "Save changes" });
};

beforeEach(() => {
  localStorage.clear();
  clearKept();
  mockAuth.user = tokenOf(1);
  serve(workout);
  api.getExerciseHistory.mockResolvedValue([]);
  api.getBodyWeightEntries.mockResolvedValue([]);
  api.deleteWorkout.mockResolvedValue();
});

test("sends back an untouched workout as it was, once, and returns to its new version", async () => {
  api.replaceWorkoutContents.mockResolvedValue({ ...workout, name: "Saved name", version: "v2", reached_goals: [] });
  await edit();
  expect(screen.getByText("Edit workout")).toBeInTheDocument();
  expect(screen.queryByText("Finish workout")).toBeNull();
  const save = screen.getByRole("button", { name: "Save changes" });
  await act(async () => { fireEvent.click(save); fireEvent.click(save); });

  expect(await screen.findByRole("heading", { name: "Saved name" })).toBeInTheDocument();
  expect(api.replaceWorkoutContents).toHaveBeenCalledTimes(1);
  expect(api.replaceWorkoutContents).toHaveBeenCalledWith(5, {
    name: "Push day", version: "v1",
    performed_exercises: [{
      id: 50, exercise_id: 1, sets: 2, reps_per_set: [5, 5], weights_per_set: [100, 100], weight_unit: "lb", superset_group: null,
    }],
  });
  expect(getDraft("edit-5")).toBeNull();
});

test("a failed save keeps the edit", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  api.replaceWorkoutContents.mockRejectedValue(new Error("offline"));
  await edit();
  await press("Save changes");
  expect(await screen.findByText(/Couldn’t save your changes/)).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveFocus();
  expect(getDraft("edit-5")).not.toBeNull();
});

test("changed elsewhere: says so and offers the newest version", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const newest = { ...workout, name: "Newest name", version: "v9" };
  api.replaceWorkoutContents.mockRejectedValue({ response: { status: 409, data: { workout: newest } } });
  await edit();
  await press("Save changes");
  expect(await screen.findByText(/changed on another device/)).toBeInTheDocument();
  expect(getDraft("edit-5")).not.toBeNull();
  await press("Use the newest version");
  expect(await screen.findByRole("heading", { name: "Newest name" })).toBeInTheDocument();
  expect(getDraft("edit-5")).toBeNull();
});

test("with everything removed, saving offers to delete the workout", async () => {
  await edit();
  await removeBench();
  await press("Save changes");
  expect(api.replaceWorkoutContents).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete workout" })); });
  await waitFor(() => expect(api.deleteWorkout).toHaveBeenCalledWith(5));
  expect(await screen.findByText("Feed page")).toBeInTheDocument(); // where the workout was opened from
  expect(getDraft("edit-5")).toBeNull();
});

test("an edit that was left can be continued or discarded on the workout's page", async () => {
  await edit();
  await removeBench();
  await press("Back");
  await press("More actions");
  expect(screen.getByRole("menuitem", { name: "Continue editing" })).toBeInTheDocument();
  await press("Discard changes", "menuitem");
  await act(async () => { fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Discard changes" })); });
  expect(getDraft("edit-5")).toBeNull();
  await press("More actions");
  expect(screen.getByRole("menuitem", { name: "Edit workout" })).toBeInTheDocument();
});

test("another user never sees it", async () => {
  startEdit(workout, tokenOf(2));
  open("/log/edit-5");
  expect(await screen.findByText("Home page")).toBeInTheDocument();
});

test("exercises only opened come back unchanged: plain, superset, cardio and bodyweight", async () => {
  serve(full);
  api.getBodyWeightEntries.mockResolvedValue([{ id: 1, date: "2026-11-30", weight: "200.0", weight_unit: "lb" }]);
  api.replaceWorkoutContents.mockResolvedValue({ ...full, version: "v2" });
  await edit();
  await press("Edit Bench Press");
  expect(screen.queryByTestId("rest-timer")).toBeNull();
  await press("Done");
  await press("Edit superset Curl · Pushdown");
  await press("Done");
  await press("Edit Running");
  await press("Update");
  await press("Edit Pull Up");
  expect(await screen.findByText(/Using 186 lb/)).toBeInTheDocument(); // its own, not the newer weigh-in
  await press("Done");
  await press("Save changes");

  const strength = { sets: 2, reps_per_set: [5, 5], weight_unit: "lb", superset_group: null };
  const rows = api.replaceWorkoutContents.mock.calls[0][1].performed_exercises;
  const group = rows[1].superset_group;
  expect(group).not.toBeNull();
  expect(rows.map((r) => (r.distance ? { ...r, distance: Number(r.distance) } : r))).toEqual([
    { id: 50, exercise_id: 1, ...strength, weights_per_set: [100, 100] },
    { id: 51, exercise_id: 2, ...strength, weights_per_set: [30, 35], superset_group: group },
    { id: 52, exercise_id: 3, ...strength, weights_per_set: [20, 22.5], weight_unit: "kg", superset_group: group },
    { id: 53, exercise_id: 4, duration_sec: 1230, distance: 3.1, distance_unit: "km" },
    { id: 54, exercise_id: 5, ...strength, weights_per_set: [0, 25] },
  ]);
});

test("a rename during an edit: the edit goes on from the renamed version", async () => {
  serve(full);
  api.updateWorkout.mockResolvedValue({ ...full, name: "Renamed", version: "v2" });
  api.replaceWorkoutContents.mockResolvedValue({ ...full, name: "Renamed", version: "v3" });
  await edit();
  await removeBench();
  await press("Back");
  await press("More actions");
  await press("Rename", "menuitem");
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "Renamed" } });
  await act(async () => { fireEvent.submit(within(dialog).getByRole("textbox").closest("form")); });
  await press("More actions");
  await press("Continue editing", "menuitem");
  await press("Save changes");
  const [, contents] = api.replaceWorkoutContents.mock.calls[0];
  expect(contents).toMatchObject({ name: "Renamed", version: "v2" });
  expect(contents.performed_exercises.map((r) => r.id)).toEqual([51, 52, 53, 54]);
});

test("saving again after an answer that got lost succeeds", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  serve(full);
  const { performed_exercises: [, ...left] } = full;
  api.replaceWorkoutContents
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce({ response: { status: 409, data: { workout: { ...full, performed_exercises: left, version: "v2" } } } });
  await edit();
  await removeBench();
  await press("Save changes");
  await press("Retry");
  expect(await screen.findByRole("heading", { name: "Push day" })).toBeInTheDocument();
  expect(screen.queryByText("Bench Press")).toBeNull();
  expect(getDraft("edit-5")).toBeNull();
});

const conflictWith = (saved) => ({ response: { status: 409, data: { workout: saved } } });

test("changes made after an answer got lost are saved on top of that save", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  serve(full);
  const { performed_exercises: [, curl, pushdown, running, pullUp] } = full;
  api.replaceWorkoutContents
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(conflictWith({ ...full, performed_exercises: [curl, pushdown, running, pullUp], version: "v2" }))
    .mockResolvedValueOnce({ ...full, performed_exercises: [curl, pushdown, running], version: "v3" });
  await edit();
  await removeBench();
  await press("Save changes");
  await press("Pull Up actions");
  await press("Remove exercise", "menuitem");
  await press("Retry");
  expect(await screen.findByRole("heading", { name: "Push day" })).toBeInTheDocument();
  expect(api.replaceWorkoutContents).toHaveBeenCalledTimes(3);
  const [, last] = api.replaceWorkoutContents.mock.calls[2];
  expect(last.version).toBe("v2");
  expect(last.performed_exercises.map((r) => r.id)).toEqual([51, 52, 53]);
  expect(getDraft("edit-5")).toBeNull();
});

test("an answer lost after adding an exercise that isn't last: saving again is enough", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  serve(full);
  const draft = startEdit(full, tokenOf(1));
  const { row_id, ...added } = { ...draft.exercises[0], id: "added", reps_per_set: [8, 8] };
  saveDraft({ ...draft, exercises: [draft.exercises[0], added, ...draft.exercises.slice(1)] });
  const [first, ...others] = full.performed_exercises;
  const saved = [first, { ...bench, id: 60, reps_per_set: [8, 8] }, ...others.map((r, i) => ({ ...r, id: 61 + i }))];
  api.replaceWorkoutContents
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(conflictWith({ ...full, performed_exercises: saved, version: "v2" }));
  open("/workouts/5", "/log/edit-5");
  await press("Save changes");
  await press("Retry");
  expect(await screen.findByRole("heading", { name: "Push day" })).toBeInTheDocument();
  expect(api.replaceWorkoutContents).toHaveBeenCalledTimes(2);
  expect(getDraft("edit-5")).toBeNull();
});

test("opened by a direct link and deleted from the editor: its page then goes Home, not to 'not found'", async () => {
  startEdit(workout, tokenOf(1));
  open("/workouts/5", "/log/edit-5");
  await removeBench();
  await press("Save changes");
  api.getWorkoutSummaries.mockResolvedValue([]);
  api.getWorkoutDetail.mockRejectedValue({ response: { status: 404 } });
  await act(async () => { fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete workout" })); });
  expect(await screen.findByText("Home page", {}, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByText("Workout not found")).toBeNull();
});

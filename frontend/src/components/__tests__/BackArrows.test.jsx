// Where each page's back arrow goes: the page it was opened from, else its own fallback.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import BodyWeightPage from "../BodyWeightPage";
import WorkoutDetailPage from "../WorkoutDetailPage";
import WeeklyVolumePage from "../analytics/WeeklyVolumePage";
import ExerciseDetailPage from "../exercises/ExerciseDetailPage";
import CrewPage from "../crew/CrewPage";
import FriendsPage from "../friends/FriendsPage";
import FriendWorkoutPage from "../friends/FriendWorkoutPage";
import ReachedGoalsPage from "../goals/ReachedGoalsPage";
import SetGoalPage from "../goals/SetGoalPage";

import { NavigationProvider } from '../../contexts/NavigationContext';
// Nothing ever loads: the arrow works before that
jest.mock("../../contexts/AuthContext", () => ({ useAuth: () => ({ user: "token" }) }));
jest.mock("../../api", () => new Proxy({}, {
  get: (_, name) => (name === "__esModule" ? true : () => new Promise(() => {})),
}));
jest.mock("../../contexts/WorkoutContext", () => {
  const workouts = { wasDeleted: () => false, workouts: [], upsertWorkout: () => {}, deleteWorkout: () => {} };
  return { useWorkouts: () => workouts };
});
jest.mock("../../contexts/ExerciseContext", () => {
  const exercises = { exercises: [], exerciseMap: {}, loadExercises: () => new Promise(() => {}) };
  return { useExercises: () => exercises };
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const path = () => window.location.pathname;
const tapBack = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  await settle();
};

describe.each([
  ["/workouts/7", WorkoutDetailPage, "/"],
  ["/body-weight", BodyWeightPage, "/"],
  ["/exercises/1", ExerciseDetailPage, "/"],
  ["/goals/reached", ReachedGoalsPage, "/analytics"],
  ["/goals/5", SetGoalPage, "/analytics"],
  ["/analytics/volume", WeeklyVolumePage, "/analytics"],
  ["/friends/workouts/7", FriendWorkoutPage, "/friends"],
  ["/friends/manage", FriendsPage, "/friends"],
  ["/friends/crew", CrewPage, "/friends"],
])("%s", (url, Page, fallback) => {
  const route = url.replace(/\d+$/, ":id");
  const open = async (start) => {
    window.history.pushState(null, "", start);
    render(
      <BrowserRouter><NavigationProvider seed={false}>
        <Routes>
          <Route path="/start" element={<Link to={url}>Open</Link>} />
          <Route path={route} element={<Page />} />
          <Route path="*" element={<p>Elsewhere</p>} />
        </Routes>
      </NavigationProvider></BrowserRouter>
    );
    await settle();
  };

  test("goes back to the page it was opened from", async () => {
    await open("/start");
    fireEvent.click(screen.getByText("Open"));
    expect(path()).toBe(url);
    await tapBack();
    expect(path()).toBe("/start");
  });

  test(`goes to ${fallback} when nothing is below it`, async () => {
    await open(url);
    await tapBack();
    expect(path()).toBe(fallback);
  });

  test("leaves nothing below its fallback", async () => {
    await open(url);
    await tapBack();
    expect(window.history.state.idx).toBe(0);
  });
});

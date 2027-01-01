import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { getStories, setReaction } from "../../api";
import { NavigationProvider, useNav } from "../../contexts/NavigationContext";
import { useStories } from "../../hooks/useStories";
import { toDateKey } from "../../utils/bodyWeight";
import { postTime } from "../../utils/feedPost";
import { FEED_KEY, STORIES_KEY } from "../../utils/keptFriends";
import { clearKept, getKept, setKept } from "../../utils/keptPages";
import { readSeenStories } from "../../utils/seenStories";
import StoriesRow from "../friends/StoriesRow";
import StoryViewer, { useStoryStep } from "../friends/StoryViewer";

let mockGender = "male";
jest.mock("../../api", () => ({ getStories: jest.fn(), setReaction: jest.fn() }));
jest.mock("../../contexts/AuthContext", () => ({ useUsername: () => "me" }));
jest.mock("../../contexts/PreferencesContext", () => ({
  usePreferences: () => ({ gender: mockGender }),
  useWeightUnit: () => "lb",
}));
jest.mock("../analytics/charts/MiniBodyMap", () => () => <svg data-testid="figure" />);

const maya = { id: 2, username: "Maya" };
const noah = { id: 3, username: "Noah" };
const workout = (id, user, more) => ({
  workout_id: id, user, name: "Chest Workout", workout_day: toDateKey(), saved_at: new Date(Date.now() - 2 * 3600e3).toISOString(),
  total_sets: 14, exercise_count: 3, total_volume: 1000, cardio_duration_sec: 0, headline: null,
  muscles: { main: ["chest"], secondary: [] }, reactions: {}, my_reaction: null, kudos_count: 0, reacted_by: [], is_own: false, ...more,
});
const person = (user, items, more) => ({
  user, is_self: false, items, latest_id: items.length ? items[items.length - 1].workout_id : null, latest_day: items.length ? toDateKey() : null, ...more,
});
const answer = (kind) => ({
  reactions: kind ? { [kind]: 1 } : {}, my_reaction: kind, reacted_by: [], kudos: [], kudos_count: kind ? 1 : 0, kudoed_by_me: !!kind,
});

function Page() {
  const stories = useStories();
  const nav = useNav();
  const { storyOf, open, close } = useStoryStep();
  return (
    <>
      <StoriesRow stories={stories} hasFriends onOpen={open} />
      <button onClick={() => nav.back()}>Phone back</button>
      {storyOf != null && <StoryViewer userId={storyOf} stories={stories} onClose={close} />}
    </>
  );
}

async function show(people) {
  setKept(STORIES_KEY, people);
  render(<MemoryRouter initialEntries={["/friends"]}><NavigationProvider><Page /></NavigationProvider></MemoryRouter>);
  await act(async () => {});
}
const openStory = async (name) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}, trained`) }));
  return screen.findByRole("dialog");
};
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

beforeEach(() => {
  clearKept();
  localStorage.clear();
  mockGender = "male";
  getStories.mockImplementation(async () => getKept(STORIES_KEY));
  setReaction.mockImplementation(async (id, kind) => answer(kind));
});

test("plays the slides, marks the person seen and reads each slide out", async () => {
  await show([person(maya, [workout(10, maya), workout(11, maya, { name: "Legs Workout" })])]);
  const dialog = await openStory("Maya");
  expect(dialog).toHaveAccessibleName("Maya's story");
  expect(readSeenStories("me")).toEqual({ 2: 11 });
  expect(within(dialog).getByText(postTime(workout(10, maya)))).toBeInTheDocument();
  expect(within(dialog).getByText("Chest day")).toBeInTheDocument();
  expect(within(dialog).getByText("14 sets")).toBeInTheDocument();
  expect(within(dialog).getByTestId("figure")).toBeInTheDocument();
  expect(within(dialog).getByRole("status")).toHaveTextContent(/1 of 2.*Chest day, 14 sets/);
  next();
  expect(within(dialog).getByRole("status")).toHaveTextContent(/2 of 2.*Leg day/);
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(within(dialog).getByRole("status")).toHaveTextContent("1 of 2");
});

test("the large number keeps a line height of its own, so that it doesn't lie over the lines around it", async () => {
  const headline = { exercise_name: "Barbell Squat", kind: "heaviest", value: 225, unit: "lb", gain: 10, set: { weight: 225, reps: 5, weight_unit: "lb" } };
  await show([person(maya, [workout(10, maya, { headline })])]);
  await openStory("Maya");
  expect(screen.getByTestId("story-value")).toHaveTextContent("225");
  expect(screen.getByTestId("story-value")).toHaveClass("leading-[0.95]");
});

test("goes on to the next unseen friend, then closes", async () => {
  await show([person(maya, [workout(10, maya)]), person(noah, [workout(12, noah)])]);
  await openStory("Maya");
  next();
  expect(screen.getByRole("dialog")).toHaveAccessibleName("Noah's story");
  expect(readSeenStories("me")).toEqual({ 2: 10, 3: 12 });
  expect(screen.getByRole("status")).toHaveTextContent(/^Noah's story, 1 of 1\. Chest day/);
  next();
  await closed();
});

test("arrow keys move, Escape closes and the focus returns to the person", async () => {
  await show([person(maya, [workout(10, maya), workout(11, maya)])]);
  const dialog = await openStory("Maya");
  fireEvent.keyDown(dialog, { key: "ArrowRight" });
  expect(screen.getByRole("status")).toHaveTextContent("2 of 2");
  fireEvent.keyDown(dialog, { key: "ArrowLeft" });
  expect(screen.getByRole("status")).toHaveTextContent("1 of 2");
  fireEvent.keyDown(dialog, { key: "Escape" });
  await closed();
  await waitFor(() => expect(screen.getByRole("button", { name: /^Maya, trained/ })).toHaveFocus());
});

test("is one back step", async () => {
  await show([person(maya, [workout(10, maya), workout(11, maya)])]);
  await openStory("Maya");
  next();
  fireEvent.click(screen.getByText("Phone back"));
  await closed();
  expect(screen.getByRole("button", { name: /^Maya, trained/ })).toBeInTheDocument();
});

test("a swipe down closes, a small or sideways one doesn't", async () => {
  await show([person(maya, [workout(10, maya)])]);
  const dialog = await openStory("Maya");
  const swipe = (x, y) => {
    const start = [{ clientX: 100, clientY: 100 }];
    fireEvent.touchStart(dialog, { touches: start, changedTouches: start }); // the dialog's scroll lock reads changedTouches
    fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 100 + x, clientY: 100 + y }] });
  };
  swipe(0, 30);
  swipe(200, 100);
  await act(async () => {});
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  swipe(10, 150);
  await closed();
});

test("the flame gives Fire and takes it back, in the kept Feed and stories too", async () => {
  const item = workout(10, maya);
  setKept(FEED_KEY, { items: [item], next: null });
  await show([person(maya, [item])]);
  await openStory("Maya");
  const flame = () => screen.getByRole("button", { name: /reaction to|React to/ });
  await act(async () => { fireEvent.click(flame()); });
  expect(setReaction).toHaveBeenLastCalledWith(10, "fire");
  expect(flame()).toHaveAttribute("aria-pressed", "true");
  expect(getKept(FEED_KEY).items[0].my_reaction).toBe("fire");
  expect(getKept(STORIES_KEY)[0].items[0].my_reaction).toBe("fire");
  await act(async () => { fireEvent.click(flame()); });
  expect(setReaction).toHaveBeenLastCalledWith(10, null);
  expect(flame()).toHaveAttribute("aria-pressed", "false");
});

test("a workout deleted meanwhile moves on", async () => {
  setReaction.mockImplementation(async () => { throw Object.assign(new Error("gone"), { response: { status: 404 } }); });
  await show([person(maya, [workout(10, maya), workout(11, maya, { name: "Back Workout" })])]);
  await openStory("Maya");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /React to/ })); });
  expect(screen.getByText("Back day")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("1 of 1");
});

test("another failure stays and says so", async () => {
  setReaction.mockImplementation(async () => { throw new Error("offline"); });
  await show([person(maya, [workout(10, maya)])]);
  await openStory("Maya");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: /React to/ })); });
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't send your reaction");
});

test("your own story: the number of reactions, no buttons for them", async () => {
  const me = { id: 1, username: "me" };
  await show([person(me, [workout(10, me, { is_own: true, kudos_count: 3 })], { is_self: true }), person(maya, [])]);
  const dialog = await openStory("You");
  expect(dialog).toHaveAccessibleName("Your story");
  expect(screen.getByText("3 reactions")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /React to|Say something/ })).not.toBeInTheDocument();
});

test("from an older server, without comment_count, there is no comment button; without a figure the muscles are words", async () => {
  mockGender = null;
  await show([person(maya, [workout(10, maya)])]);
  await openStory("Maya");
  expect(screen.queryByText("Say something nice")).not.toBeInTheDocument();
  expect(screen.queryByTestId("figure")).not.toBeInTheDocument();
  expect(screen.getByTestId("story-muscles")).toHaveTextContent(/chest/i);
});

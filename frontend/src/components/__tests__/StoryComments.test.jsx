import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import { getStories, getComments, postComment } from "../../api";
import { NavigationProvider, useNav } from "../../contexts/NavigationContext";
import { useStories } from "../../hooks/useStories";
import { toDateKey } from "../../utils/bodyWeight";
import { FEED_KEY, STORIES_KEY } from "../../utils/keptFriends";
import { clearKept, getKept, setKept } from "../../utils/keptPages";
import StoriesRow from "../friends/StoriesRow";
import StoryViewer, { useStoryStep } from "../friends/StoryViewer";

jest.mock("../../api", () => ({ getStories: jest.fn(), setReaction: jest.fn(), getComments: jest.fn(), postComment: jest.fn() }));
jest.mock("../../contexts/AuthContext", () => ({ useUsername: () => "me" }));
jest.mock("../../contexts/PreferencesContext", () => ({
  usePreferences: () => ({ gender: "male" }),
  useWeightUnit: () => "lb",
}));
jest.mock("../analytics/charts/MiniBodyMap", () => () => <svg />);

const me = { id: 1, username: "me" };
const maya = { id: 2, username: "Maya" };
const workout = (id, user, more) => ({
  workout_id: id, user, name: "Chest Workout", workout_day: toDateKey(), saved_at: new Date(Date.now() - 2 * 3600e3).toISOString(),
  total_sets: 14, exercise_count: 3, total_volume: 1000, cardio_duration_sec: 0, headline: null,
  muscles: { main: ["chest"], secondary: [] }, reactions: {}, my_reaction: null, kudos_count: 0, reacted_by: [], is_own: user === me,
  comment_count: 0, latest_comment: null, ...more,
});
const person = (user, items) => ({
  user, is_self: user === me, items, latest_id: items.length ? items[items.length - 1].workout_id : null, latest_day: items.length ? toDateKey() : null,
});
const comment = (id, user, text) => ({
  id, user, text, created_at: new Date().toISOString(), parent_id: null, is_own: user === me, like_count: 0, liked_by_me: false,
});

function Page() {
  const nav = useNav();
  const { storyOf, open, close } = useStoryStep();
  const stories = useStories({ viewing: storyOf != null });
  return (
    <>
      <StoriesRow stories={stories} hasFriends onOpen={open} />
      <button onClick={() => nav.back()}>Phone back</button>
      {storyOf != null && <StoryViewer userId={storyOf} stories={stories} onClose={close} />}
    </>
  );
}

async function openStory(people, name) {
  setKept(STORIES_KEY, people);
  setKept(FEED_KEY, { items: people.flatMap((p) => p.items), next: null });
  render(<MemoryRouter initialEntries={["/friends"]}><NavigationProvider><Page /></NavigationProvider></MemoryRouter>);
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}, trained`) }));
  await screen.findByRole("dialog");
}
const openMaya = (more) => openStory([person(maya, [workout(10, maya), workout(11, maya, more)])], "Maya");
const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const say = () => screen.getByRole("button", { name: "Say something nice" });
const openSheet = async (button) => {
  await act(async () => { fireEvent.click(button); });
  return screen.findByRole("dialog", { name: "Comments" });
};
const backOnSecondSlide = async () => {
  await waitFor(() => expect(screen.getByRole("dialog")).toHaveAccessibleName("Maya's story"));
  expect(within(screen.getByRole("dialog")).getAllByRole("status")[0]).toHaveTextContent("2 of 2");
  await waitFor(() => expect(say()).toHaveFocus());
};

beforeEach(() => {
  clearKept();
  localStorage.clear();
  global.ResizeObserver = global.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
  getStories.mockImplementation(async () => getKept(STORIES_KEY));
  getComments.mockResolvedValue([]);
  postComment.mockImplementation(async (id, text) => comment(50, me, text));
});

test("a friend's story: opens the comments of that workout with the field focused; the story behind is hidden", async () => {
  await openMaya();
  next();
  await openSheet(say());
  expect(getComments.mock.calls[0][0]).toBe(11);
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Write a comment" })).toHaveFocus());
  expect(screen.getAllByRole("dialog")).toHaveLength(1); // aria-hidden reaches the story
});

test("Escape closes only the sheet: same slide, focus on the button; the next Escape closes the story", async () => {
  await openMaya();
  next();
  const sheet = await openSheet(say());
  fireEvent.keyDown(within(sheet).getByRole("textbox"), { key: "ArrowLeft" }); // moves in the text, not in the story
  fireEvent.keyDown(within(sheet).getByRole("textbox"), { key: "Escape" });
  await backOnSecondSlide();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("the phone's back closes only the sheet", async () => {
  await openMaya();
  next();
  await openSheet(say());
  await act(async () => { fireEvent.click(screen.getByText("Phone back")); });
  await backOnSecondSlide();
});

test("a swipe down on the sheet doesn't close the story", async () => {
  await openMaya();
  next();
  const sheet = await openSheet(say());
  const at = (clientY) => [{ clientX: 100, clientY }];
  fireEvent.touchStart(sheet, { touches: at(100), changedTouches: at(100) });
  fireEvent.touchEnd(sheet, { changedTouches: at(400) });
  fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
  await backOnSecondSlide();
});

test("a sent comment counts in the story and in the Feed", async () => {
  await openMaya({ comment_count: 1, latest_comment: comment(40, maya, "Hi") });
  getComments.mockResolvedValue([comment(40, maya, "Hi")]);
  next();
  expect(screen.getByText("1 comment")).toBeInTheDocument();
  const sheet = await openSheet(say());
  await within(sheet).findByText("Hi");
  fireEvent.change(within(sheet).getByRole("textbox"), { target: { value: "Strong one" } });
  await act(async () => { fireEvent.click(within(sheet).getByRole("button", { name: "Send" })); });
  expect(postComment.mock.calls[0].slice(0, 2)).toEqual([11, "Strong one"]);
  fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
  await backOnSecondSlide();
  expect(screen.getByText("2 comments")).toBeInTheDocument();
  expect(getKept(FEED_KEY).items[1].comment_count).toBe(2);
});

test("your own story: the button says how many, and the field isn't focused", async () => {
  getComments.mockResolvedValue([1, 2, 3].map((id) => comment(id, maya, `Hi ${id}`)));
  await openStory([person(me, [workout(10, me, { comment_count: 3, kudos_count: 2 }), workout(11, me)]), person(maya, [])], "You");
  expect(screen.getByText("2 reactions")).toBeInTheDocument();
  const sheet = await openSheet(screen.getByRole("button", { name: "3 comments" }));
  await within(sheet).findByText("Hi 3");
  expect(within(sheet).getByRole("heading", { name: "Comments" })).toHaveFocus();
  fireEvent.click(within(sheet).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.getByRole("dialog")).toHaveAccessibleName("Your story"));
  next();
  expect(screen.getByRole("button", { name: "No comments yet" })).toBeInTheDocument();
});

describe("comments on the second friend's story, second slide", () => {
  const noah = { id: 3, username: "Noah" };
  const people = [person(maya, [workout(10, maya)]), person(noah, [workout(20, noah), workout(21, noah)])];
  const Elsewhere = () => {
    const nav = useNav();
    return <button onClick={() => nav.back()}>Return</button>;
  };
  const Leave = () => {
    const nav = useNav();
    return <button onClick={() => nav.go("/friends/people/3")}>Leave</button>;
  };
  const app = (
    <NavigationProvider>
      <Routes>
        <Route path="/friends" element={<><Page /><Leave /></>} />
        <Route path="/friends/people/:id" element={<Elsewhere />} />
      </Routes>
    </NavigationProvider>
  );
  const start = async (Router, props) => {
    setKept(STORIES_KEY, people);
    const view = render(<Router {...props}>{app}</Router>);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: /^Maya, trained/ }));
    await screen.findByRole("dialog");
    next();
    next();
    await openSheet(say());
    return view;
  };
  const onNoahsSecond = async () => {
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveAccessibleName("Noah's story"));
    expect(within(screen.getByRole("dialog")).getAllByRole("status")[0]).toHaveTextContent(/2 of 2/);
  };
  const phoneBack = () => act(async () => { fireEvent.click(screen.getByText("Phone back")); });

  test("back returns to it", async () => {
    await start(MemoryRouter, { initialEntries: ["/friends"] });
    await phoneBack();
    await onNoahsSecond();
  });

  test("a link out of the comments and back: the comments again, under them that slide", async () => {
    await start(MemoryRouter, { initialEntries: ["/friends"] });
    await act(async () => { fireEvent.click(screen.getByText("Leave")); });
    await act(async () => { fireEvent.click(await screen.findByText("Return")); });
    await screen.findByRole("dialog", { name: "Comments" });
    await phoneBack();
    await onNoahsSecond();
  });

  test("so does loading the page again, with the comments open and without", async () => {
    window.history.replaceState(null, "", "/friends");
    let view = await start(BrowserRouter);
    const again = async () => {
      view.unmount();
      view = render(<BrowserRouter>{app}</BrowserRouter>);
      await act(async () => {});
    };
    await again();
    await screen.findByRole("dialog", { name: "Comments" });
    await phoneBack();
    await onNoahsSecond();
    await again();
    await onNoahsSecond();
  });
});

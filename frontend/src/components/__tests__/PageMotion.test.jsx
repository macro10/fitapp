import { act, fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { NavigationProvider, useLastTab, useNav } from "../../contexts/NavigationContext";
import { endSlide, slidePage } from "../../utils/pageMotion";
import { Sheet, SheetContent, SheetTitle } from "../ui/sheet";
import LeaveSummary from "../LeaveSummary";
import { ScrollKeeper } from "../../contexts/NavigationContext";

// The browser's part: takes its picture a moment later, then runs the callback and waits for it.
let slides;
let pictureDelay;
const snapshot = () => ({
  page: screen.queryByRole("heading", { level: 1, hidden: true })?.textContent,
  scrolledTo: window.scrollTo.mock.calls.at(-1)?.[1],
  sheet: !!screen.queryByText("The sheet"),
});
function fakeStart(update) {
  const { slide: direction } = document.documentElement.dataset;
  const slide = { direction, skipped: false };
  slides.push(slide);
  let skip;
  let finish;
  const finished = new Promise((resolve) => { finish = resolve; });
  const ready = new Promise((resolve, reject) => {
    skip = () => {
      if (slide.skipped) return;
      slide.skipped = true;
      reject(new DOMException("skipped", "AbortError"));
    };
    setTimeout(async () => {
      if (!slide.skipped) slide.old = snapshot();
      await update();
      slide.next = snapshot();
      slide.finish = finish;
      resolve();
    }, pictureDelay);
  });
  return { ready, finished, skipTransition: skip };
}

const SUMMARY = "/workouts/1/summary";
function Page({ name }) {
  const navigate = useNavigate();
  const nav = useNav();
  const lastTab = useLastTab();
  const goBack = () => nav.back({ fallback: "/" });
  const tapHomeTab = () => nav.back({ fallback: "/", slide: false }); // as BottomNav does
  return (
    <div>
      <h1>{name}</h1>
      <button onClick={goBack}>Back</button>
      <button onClick={() => nav.back({ to: lastTab })}>Done</button>
      <button onClick={() => navigate(SUMMARY, { replace: true })}>replace</button>
      <button onClick={() => navigate("/body-weight?x=1")}>same page</button>
      <button onClick={() => navigate("/auth")}>log out</button>
      <button onClick={() => { navigate("/body-weight"); navigate("/goals/new"); }}>two at once</button>
      <Link to="/body-weight">weight</Link>
      <button onClick={() => slidePage("forward", () => navigate("/body-weight"))}>slid by the page</button>
      <Link to="/analytics" state={{ fromHome: true }}>progress</Link>
      <button type="button" onClick={tapHomeTab}>home tab</button>
      <Link to="/old">redirected</Link>
      <Link to={SUMMARY}>summary</Link>
      <WithSheet />
    </div>
  );
}
function WithSheet() {
  const navigate = useNavigate();
  return (
    <Sheet defaultOpen={window.location.hash === "#sheet"}>
      <SheetContent>
        <SheetTitle>The sheet</SheetTitle>
        <button onClick={() => navigate("/body-weight")}>from sheet</button>
      </SheetContent>
    </Sheet>
  );
}

const wait = (ms) => act(() => new Promise((resolve) => { setTimeout(resolve, ms); }));
const settle = async () => { for (let i = 0; i < 5; i += 1) await wait(15); };
const tap = async (name) => { fireEvent.click(screen.getByText(name)); await settle(); };
const at = () => screen.getByRole("heading", { level: 1, hidden: true }).textContent;

function open(path = "/") {
  window.history.pushState(null, "", path);
  render(
    <BrowserRouter>
      <NavigationProvider>
        <Routes>
          <Route path="/" element={<Page name="Home" />} />
          <Route path="/analytics" element={<Page name="Progress" />} />
          <Route path="/body-weight" element={<Page name="Weight" />} />
          <Route path="/goals/new" element={<Page name="Goal" />} />
          <Route path="/old" element={<Navigate to="/goals/new" replace />} />
          <Route path="/auth" element={<Page name="Login" />} />
          <Route path={SUMMARY} element={<Page name="Summary" />} />
        </Routes>
        <ScrollKeeper />
        <LeaveSummary />
      </NavigationProvider>
    </BrowserRouter>
  );
}

beforeEach(() => {
  slides = [];
  pictureDelay = 5;
  window.scrollTo = jest.fn();
  document.startViewTransition = jest.fn(fakeStart);
});
afterEach(() => {
  endSlide();
  delete document.startViewTransition;
  delete window.matchMedia;
});

test("a tap to another page slides forward, with the new page's scroll set before its picture", async () => {
  open();
  expect(slides).toEqual([]);
  await tap("weight");
  expect(slides).toMatchObject([{ direction: "forward", old: { page: "Home" }, next: { page: "Weight", scrolledTo: 0 } }]);
  expect(slides[0]).toMatchObject({ skipped: false });
  await act(async () => slides[0].finish());
  expect(document.documentElement.dataset.slide).toBeUndefined();
});

test("a tap the page slides itself slides once, not again in the navigator", async () => {
  open();
  await tap("slid by the page");
  expect(at()).toBe("Weight");
  expect(slides).toMatchObject([{ direction: "forward", skipped: false, old: { page: "Home" }, next: { page: "Weight" } }]);
});

test("our back slides back and shows the page where it was left", async () => {
  open();
  window.scrollY = 320;
  await tap("weight");
  window.scrollY = 0;
  await tap("Back");
  expect(slides[1]).toMatchObject({ direction: "back", skipped: false, old: { page: "Weight" }, next: { page: "Home", scrolledTo: 320 } });
});

test("back with nothing below slides back to the fallback", async () => {
  open("/body-weight");
  await tap("Back");
  expect(slides).toMatchObject([{ direction: "back", next: { page: "Home" } }]);
});

test("tabs don't slide, the step back to Home neither", async () => {
  open();
  await tap("progress");
  expect(at()).toBe("Progress");
  expect(slides).toEqual([]);
  await tap("home tab");
  expect(at()).toBe("Home");
  expect(slides).toEqual([]);
});

test.each(["replace", "log out"])("no slide for %s", async (name) => {
  open("/body-weight");
  await tap(name);
  expect(at()).not.toBe("Weight");
  expect(slides).toEqual([]);
});

test("no slide for the same page with another query", async () => {
  open("/body-weight");
  await tap("same page");
  expect(window.location.search).toBe("?x=1");
  expect(slides).toEqual([]);
});

test("a swipe has no slide, and ends the one under way", async () => {
  open();
  await tap("weight");
  window.history.back();
  await settle();
  expect(at()).toBe("Home");
  expect(slides).toMatchObject([{ direction: "forward", skipped: true }]);
});

test("the sheet goes with the old page", async () => {
  open("/#sheet");
  await settle();
  expect(slides).toEqual([]); // opening it isn't a navigation
  await tap("from sheet");
  expect(slides).toMatchObject([{ old: { page: "Home", sheet: true }, next: { page: "Weight", sheet: false } }]);
  window.history.back();
  await settle();
  expect(at()).toBe("Home");
});

test("Done on the summary slides straight to Home, past the page below it", async () => {
  open("/body-weight");
  await tap("summary");
  await tap("Done");
  expect(slides[1]).toMatchObject({ direction: "back", next: { page: "Home" } });
});

test("Done on the summary of a workout started from a tab returns to that tab, with no dead step", async () => {
  open();
  await tap("progress");
  await tap("summary");
  await tap("Done");
  expect(at()).toBe("Progress");
  expect(slides.slice(1)).toMatchObject([{ direction: "back", next: { page: "Progress" } }]);
  expect(window.history.state.idx).toBe(1); // Home, Progress: the summary's entry is gone
});

test("a redirect keeps the slide that led to it", async () => {
  open();
  await tap("redirected");
  expect(at()).toBe("Goal");
  expect(slides).toMatchObject([{ direction: "forward", skipped: false }]);
});

test("a second navigation ends the first at once, and both happen in order", async () => {
  open();
  await tap("two at once");
  expect(at()).toBe("Goal");
  expect(window.history.state.idx).toBe(2);
  expect(slides).toMatchObject([{ skipped: true }, { skipped: false, next: { page: "Goal" } }]);
});

test.each([["tap", fireEvent.pointerDown], ["key", fireEvent.keyDown]])("a %s ends the slide", async (_, press) => {
  open();
  await tap("weight");
  expect(slides[0].skipped).toBe(false);
  press(document.body);
  expect(slides[0].skipped).toBe(true);
});

test("a browser that is slow with its picture doesn't hold up the tap", async () => {
  pictureDelay = 1000;
  open();
  fireEvent.click(screen.getByText("weight"));
  await wait(150);
  expect(at()).toBe("Weight");
  expect(slides[0].skipped).toBe(true);
});

test("a step back that doesn't happen: the screen is let go, then the fallback", async () => {
  open();
  await tap("summary");
  await tap("weight");
  const go = jest.spyOn(window.history, "go").mockImplementation(() => {});
  fireEvent.click(screen.getByText("Back"));
  await wait(420);
  expect(slides[2].skipped).toBe(true);
  expect(at()).toBe("Weight");
  await wait(200);
  expect(at()).toBe("Home");
  expect(slides[3]).toMatchObject({ direction: "back", next: { page: "Home" } });
  go.mockRestore();
});

test("Reduce Motion, or a browser without support: the page just changes", async () => {
  window.matchMedia = (query) => ({ matches: query.includes("reduce") });
  open();
  fireEvent.click(screen.getByText("weight"));
  expect(at()).toBe("Weight"); // at once, no round trip
  expect(slides).toEqual([]);
  delete window.matchMedia;
  delete document.startViewTransition;
  const navigate = jest.fn();
  slidePage("forward", navigate);
  expect(navigate).toHaveBeenCalledTimes(1);
});

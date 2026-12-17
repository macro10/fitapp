import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import useGoBack from "../useGoBack";

let goBack;
function Page({ steps }) {
  goBack = useGoBack("/fallback", { steps });
  return (
    <>
      <button type="button" onClick={goBack}>Back</button>
      <Link to="/other">Other</Link>
      <Link to="/second">Second</Link>
    </>
  );
}

const wait = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const LONGER_THAN_THE_WAIT = 700;
const path = () => window.location.pathname;
const tapBack = () => fireEvent.click(screen.getByRole("button", { name: "Back" }));
const open = (url) => {
  window.history.pushState(null, "", url);
  render(
    <StrictMode>
      <BrowserRouter>
        <Routes>
          <Route path="/start" element={<Link to="/page">Open</Link>} />
          <Route path="/page" element={<Page />} />
          <Route path="/second" element={<Page steps={2} />} />
          <Route path="*" element={<p>Elsewhere</p>} />
        </Routes>
      </BrowserRouter>
    </StrictMode>
  );
};
const openFromStart = () => {
  open("/start");
  fireEvent.click(screen.getByText("Open"));
};

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

test("goes one step back, and stays there", async () => {
  openFromStart();
  tapBack();
  await wait(60); // act() renders the step only when it ends
  await wait(LONGER_THAN_THE_WAIT);
  expect(path()).toBe("/start");
  expect(window.history.state.idx).toBe(0);
});

test("with two steps, leaves the page below too", async () => {
  openFromStart();
  fireEvent.click(screen.getByText("Second"));
  tapBack();
  await wait(60);
  await wait(LONGER_THAN_THE_WAIT);
  expect(path()).toBe("/start");
});

test("takes the fallback's place when nothing is below the page", async () => {
  open("/page");
  tapBack();
  expect(path()).toBe("/fallback");
  expect(window.history.state.idx).toBe(0);
});

// iOS restored the app without its history: the entry keeps its number, but back does nothing
describe("when the step back doesn't happen", () => {
  let go;
  beforeEach(() => {
    openFromStart();
    go = jest.spyOn(window.history, "go").mockImplementation(() => {});
  });

  test("puts the fallback in the page's place after a short wait", async () => {
    tapBack();
    expect(path()).toBe("/page");
    await wait(LONGER_THAN_THE_WAIT);
    expect(path()).toBe("/fallback");
    expect(window.history.state.idx).toBe(1);
  });

  test("asks once, however often it is tapped", async () => {
    const replaced = jest.spyOn(window.history, "replaceState");
    tapBack();
    tapBack();
    await wait(100);
    tapBack();
    await wait(LONGER_THAN_THE_WAIT);
    expect(go).toHaveBeenCalledTimes(1);
    expect(replaced).toHaveBeenCalledTimes(1);
  });

  test("doesn't move someone who went on to another page meanwhile", async () => {
    tapBack();
    fireEvent.click(screen.getByText("Other"));
    await wait(LONGER_THAN_THE_WAIT);
    expect(path()).toBe("/other");
  });
});

test("the wait starts with the step, not with the tap: a slide may hold the step up", async () => {
  openFromStart();
  let takePicture;
  document.startViewTransition = (update) => {
    takePicture = update;
    return { ready: Promise.resolve(), finished: new Promise(() => {}), skipTransition: () => {} };
  };
  const timers = jest.spyOn(window, "setTimeout");
  const waits = () => timers.mock.calls.filter(([, ms]) => ms === 500).length;
  tapBack();
  expect(waits()).toBe(0);
  act(() => { takePicture(); });
  expect(waits()).toBe(1);
  timers.mockRestore();
  delete document.startViewTransition;
  await wait(60); // act() holds back the new page's render while it waits
  await wait(LONGER_THAN_THE_WAIT);
  expect(path()).toBe("/start");
});

test("does nothing once the page is gone (a save that ends late)", async () => {
  openFromStart();
  fireEvent.click(screen.getByText("Other"));
  goBack();
  await wait(LONGER_THAN_THE_WAIT);
  expect(path()).toBe("/other");
});

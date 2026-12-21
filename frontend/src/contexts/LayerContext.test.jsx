// TEMP-06: the logger's exercise screen as a back step (useLoggerStep). Overlays are not steps: __tests__/Overlays.test.jsx.
import { StrictMode, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { LayerProvider, useLoggerStep } from "./LayerContext";

// A real browser router: jsdom answers history.back() later, as browsers do.
let renders;
let saving;

function Page() {
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState(false);
  useLoggerStep(step, () => { if (!saving) setStep(false); });
  renders.push(location);
  return (
    <div>
      <h1>Page</h1>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
      <button onClick={() => setStep(true)}>open step</button>
      {step && (
        <section>
          <h2>The step</h2>
          <button onClick={() => setStep(false)}>done</button>
          <button onClick={() => navigate("/other")}>push</button>
          <button onClick={() => navigate("/other", { replace: true })}>replace</button>
          <button onClick={() => navigate(-1)}>go back</button>
          <button onClick={() => navigate("/page", { replace: true, state: { own: 2 } })}>own state</button>
        </section>
      )}
    </div>
  );
}

const Named = ({ name }) => <h1>{name}</h1>;

function show({ strict = false } = {}) {
  const app = (
    <BrowserRouter>
      <LayerProvider>
        <Routes>
          <Route path="/" element={<Named name="Start" />} />
          <Route path="/page" element={<Page />} />
          <Route path="/other" element={<Named name="Other" />} />
        </Routes>
      </LayerProvider>
    </BrowserRouter>
  );
  return render(strict ? <StrictMode>{app}</StrictMode> : app);
}

// React renders when act ends, so a step that answers another step needs a round of its own
const settleHistory = async () => {
  for (let i = 0; i < 3; i += 1) await act(() => new Promise((resolve) => { setTimeout(resolve, 20); }));
};
const go = async (delta) => { window.history.go(delta); await settleHistory(); };
const back = () => go(-1);
const forward = () => go(1);
const tap = (name) => fireEvent.click(screen.getByText(name));
const step = () => screen.queryByText("The step");
const at = (name) => screen.getByRole("heading", { level: 1, name, hidden: true });
const layer = () => window.history.state?.usr?.layer;

beforeEach(() => {
  renders = [];
  saving = false;
  window.history.pushState(null, "", "/");
  window.history.pushState({ key: "page", usr: { own: 1 } }, "", "/page");
});

describe.each([["plain", false], ["StrictMode", true]])("logger step (%s)", (_, strict) => {
  test("back closes the step, the next back leaves the page, forward reopens nothing", async () => {
    show({ strict });
    tap("open step");
    expect(layer()).toBe(1);
    await back();
    expect(step()).toBeNull();
    at("Page");
    await forward();
    expect(step()).toBeNull();
    expect(layer()).toBeUndefined();
    await back();
    at("Start");
  });

  test("closed by Done leaves no step", async () => {
    show({ strict });
    tap("open step");
    tap("done");
    await settleHistory();
    expect(layer()).toBeUndefined();
    await back();
    at("Start");
  });

  test("a step that refuses to close keeps its entry", async () => {
    show({ strict });
    tap("open step");
    saving = true;
    await back();
    expect(step()).toBeInTheDocument();
    expect(layer()).toBe(1);
    saving = false;
    await back();
    expect(step()).toBeNull();
    at("Page");
  });

  test("push from the step: back returns to the page without it", async () => {
    show({ strict });
    tap("open step");
    tap("push");
    await settleHistory();
    at("Other");
    await back();
    at("Page");
    expect(step()).toBeNull();
    await back();
    at("Start");
  });

  test("replace from the step: back skips the page that was replaced", async () => {
    show({ strict });
    tap("open step");
    tap("replace");
    await settleHistory();
    at("Other");
    await back();
    at("Start");
  });

  test("navigate(-1) from the step leaves the page", async () => {
    show({ strict });
    tap("open step");
    tap("go back");
    await settleHistory();
    at("Start");
  });

  test("quick open and close, and open again", async () => {
    show({ strict });
    tap("open step");
    tap("done");
    tap("open step");
    await settleHistory();
    expect(step()).toBeInTheDocument();
    expect(layer()).toBe(1);
    await back();
    expect(step()).toBeNull();
    at("Page");
  });

  test("a page that replaces its own state keeps the step open", async () => {
    show({ strict });
    tap("open step");
    tap("own state");
    await settleHistory();
    expect(step()).toBeInTheDocument();
    expect(screen.getByTestId("state")).toHaveTextContent('{"own":2}');
  });
});

test("the page sees its own location, unchanged, while the step opens and closes", async () => {
  show();
  const before = renders[renders.length - 1];
  tap("open step");
  await back();
  expect(new Set(renders)).toEqual(new Set([before]));
  expect(before).toMatchObject({ key: "page", state: { own: 1 } });
});

test("a step entry restored without its history becomes the page", async () => {
  window.history.replaceState({ key: "lost", usr: { layer: 1 } }, "", "/page");
  const spy = jest.spyOn(window.history, "go").mockImplementation(() => {});
  show();
  await waitFor(() => expect(layer()).toBeUndefined(), { timeout: 3000 });
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockRestore();
  at("Page");
});

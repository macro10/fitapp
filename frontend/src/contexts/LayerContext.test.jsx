import { StrictMode, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { LayerProvider } from "./LayerContext";
import { ConfirmSheet, Sheet, SheetContent, SheetTitle } from "../components/ui/sheet";
import { ActionMenu } from "../components/ui/action-menu";

// A real browser router: jsdom answers history.back() later, as browsers do.
let renders;
let saving;
let deleted;

function Page() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  renders.push(location);
  return (
    <div>
      <h1>Page</h1>
      <p data-testid="key">{location.key}</p>
      <p data-testid="state">{JSON.stringify(location.state)}</p>
      <button onClick={() => setSheet(true)}>open sheet</button>
      <button onClick={() => { setSheet(false); navigate("/other"); }}>leave from outside</button>
      <ActionMenu items={[
        { label: "Delete", onSelect: () => setConfirm(true) },
        { label: "Edit", onSelect: () => navigate("/other") },
      ]} />
      <Sheet open={sheet} onOpenChange={(next) => { if (!saving) setSheet(next); }}>
        <SheetContent>
          <SheetTitle>The sheet</SheetTitle>
          <Link to="/other">link</Link>
          <button onClick={() => navigate("/other")}>push</button>
          <button onClick={() => navigate("/other", { replace: true })}>replace</button>
          <button onClick={() => navigate(-1)}>go back</button>
          <button onClick={() => setSheet(false)}>close</button>
          <button onClick={() => { setSheet(false); setTimeout(() => navigate("/other")); }}>close, then push</button>
          <button onClick={() => navigate("/page", { replace: true, state: { own: 2 } })}>own state</button>
          <button onClick={() => setConfirm(true)}>confirm</button>
          <button onClick={() => { setSheet(false); setConfirm(false); }}>close both</button>
        </SheetContent>
      </Sheet>
      <ConfirmSheet open={confirm} onOpenChange={setConfirm} title="Sure?" confirmLabel="Yes"
        onConfirm={() => { deleted = true; navigate("/other", { replace: true }); }} />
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
const tapMenu = (name) => { fireEvent.click(screen.getByLabelText("More actions")); fireEvent.click(screen.getByText(name)); };
const sheet = () => screen.queryByText("The sheet");
const confirm = () => screen.queryByText("Sure?");
const at = (name) => screen.getByRole("heading", { level: 1, name, hidden: true });
const layer = () => window.history.state?.usr?.layer;

beforeEach(() => {
  renders = [];
  saving = false;
  deleted = false;
  window.history.pushState(null, "", "/");
  window.history.pushState({ key: "page", usr: { own: 1 } }, "", "/page");
});

describe.each([["plain", false], ["StrictMode", true]])("layers (%s)", (_, strict) => {
  test("back closes the sheet, the next back leaves the page, forward reopens nothing", async () => {
    show({ strict });
    tap("open sheet");
    expect(sheet()).toBeInTheDocument();
    expect(layer()).toBe(1);
    await back();
    expect(sheet()).toBeNull();
    at("Page");
    await forward();
    expect(sheet()).toBeNull();
    expect(layer()).toBeUndefined();
    at("Page");
    await back();
    at("Start");
  });

  test.each(["close", "Close", "Escape"])("closed by %s leaves no step", async (how) => {
    show({ strict });
    tap("open sheet");
    if (how === "Escape") fireEvent.keyDown(document.activeElement, { key: "Escape" });
    else tap(how);
    await settleHistory();
    expect(sheet()).toBeNull();
    expect(layer()).toBeUndefined();
    await back();
    at("Start");
  });

  test("back closes only the top one, and is Cancel on a confirmation", async () => {
    show({ strict });
    tap("open sheet");
    tap("confirm");
    expect(layer()).toBe(2);
    await back();
    expect(confirm()).toBeNull();
    expect(deleted).toBe(false);
    expect(sheet()).toBeInTheDocument();
    await back();
    expect(sheet()).toBeNull();
    at("Page");
  });

  test("a menu that opens a confirmation is one step", async () => {
    show({ strict });
    tapMenu("Delete");
    await settleHistory();
    expect(layer()).toBe(1);
    await back();
    expect(confirm()).toBeNull();
    expect(deleted).toBe(false);
    await back();
    at("Start");
  });

  test("two layers closing at once", async () => {
    show({ strict });
    tap("open sheet");
    tap("confirm");
    tap("close both");
    await settleHistory();
    expect(layer()).toBeUndefined();
    await back();
    at("Start");
  });

  test("a sheet that refuses to close keeps its step", async () => {
    show({ strict });
    tap("open sheet");
    saving = true;
    await back();
    expect(sheet()).toBeInTheDocument();
    expect(layer()).toBe(1);
    saving = false;
    await back();
    expect(sheet()).toBeNull();
    at("Page");
  });

  test.each(["link", "push", "close, then push"])("%s: back returns to the page without the sheet", async (how) => {
    show({ strict });
    tap("open sheet");
    tap(how);
    await settleHistory();
    at("Other");
    await back();
    at("Page");
    expect(sheet()).toBeNull();
    await back();
    at("Start");
  });

  test("replace from a sheet: back skips the page that was replaced", async () => {
    show({ strict });
    tap("open sheet");
    tap("replace");
    await settleHistory();
    at("Other");
    await back();
    at("Start");
  });

  test("navigate(-1) from a sheet leaves the page", async () => {
    show({ strict });
    tap("open sheet");
    tap("go back");
    await settleHistory();
    at("Start");
  });

  test("a menu item that opens a page, and a confirmation that replaces it from two deep", async () => {
    show({ strict });
    tapMenu("Edit");
    await settleHistory();
    at("Other");
    await back();
    at("Page");
    tap("open sheet");
    tap("confirm");
    tap("Yes");
    await settleHistory();
    at("Other");
    await back();
    at("Start");
  });

  test("quick open and close, and open again while closing", async () => {
    show({ strict });
    tap("open sheet");
    tap("close");
    tap("open sheet");
    await settleHistory();
    expect(sheet()).toBeInTheDocument();
    expect(layer()).toBe(1);
    tap("close");
    tap("open sheet");
    tap("close");
    await settleHistory();
    expect(layer()).toBeUndefined();
    await back();
    at("Start");
  });

  test("a page that replaces its own state keeps the sheet open", async () => {
    show({ strict });
    tap("open sheet");
    tap("own state");
    await settleHistory();
    expect(sheet()).toBeInTheDocument();
    expect(screen.getByTestId("state")).toHaveTextContent('{"own":2}');
    await back();
    expect(sheet()).toBeNull();
    await back();
    at("Start");
  });

  test("reload with layers open leaves no step and opens nothing", async () => {
    const { unmount } = show({ strict });
    tap("open sheet");
    tap("confirm");
    unmount();
    expect(layer()).toBe(2);
    show({ strict });
    await settleHistory();
    expect(sheet()).toBeNull();
    expect(layer()).toBeUndefined();
    expect(screen.getByTestId("state")).toHaveTextContent('{"own":1}');
    await back();
    at("Start");
  });
});

test("the page sees its own location, unchanged, while a sheet opens and closes", async () => {
  show();
  const before = renders[renders.length - 1];
  tap("open sheet");
  await back();
  expect(new Set(renders)).toEqual(new Set([before]));
  expect(before).toMatchObject({ key: "page", state: { own: 1 } });
});

test("a layer entry restored without its history becomes the page", async () => {
  window.history.replaceState({ key: "lost", usr: { layer: 1 } }, "", "/page");
  const go = jest.spyOn(window.history, "go").mockImplementation(() => {});
  show();
  await waitFor(() => expect(layer()).toBeUndefined(), { timeout: 3000 });
  expect(go).toHaveBeenCalledTimes(1);
  go.mockRestore();
  at("Page");
});

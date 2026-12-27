import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { NavigationProvider, Redirect, useNav, useSheetState } from "../NavigationContext";
import { configureHealthSignals, flushScreens } from "../../utils/healthSignals";

let send;
beforeEach(() => {
  send = jest.fn();
  localStorage.setItem("token", "t");
  configureHealthSignals({ enabled: true, send });
});
afterEach(() => {
  configureHealthSignals();
  localStorage.clear();
});

function Page({ name }) {
  const nav = useNav();
  const [open, setOpen] = useSheetState("demo");
  return (
    <div>
      <h1>{name}</h1>
      <button onClick={() => nav.go("/workouts/12")}>workout</button>
      <button onClick={() => nav.go("/workouts/13")}>other workout</button>
      <button onClick={() => nav.go("/invite/secret-token-1")}>invite</button>
      <button onClick={() => nav.go("/log")}>log</button>
      <button onClick={() => setOpen(!open)}>sheet</button>
      {open && <p>sheet open</p>}
    </div>
  );
}

const renderApp = () => render(
  <MemoryRouter initialEntries={["/"]}>
    <NavigationProvider seed={false}>
      <Routes>
        <Route path="/" element={<Page name="home" />} />
        <Route path="/workouts/:id" element={<Page name="workout" />} />
        <Route path="/invite/:token" element={<Page name="invite" />} />
        <Route path="/log" element={<Redirect to="/" />} />
      </Routes>
    </NavigationProvider>
  </MemoryRouter>
);

const counted = () => {
  act(() => flushScreens());
  const views = send.mock.calls.filter(([path]) => path === "screens/").flatMap(([, body]) => body.views);
  send.mockClear();
  return Object.fromEntries(views.map(({ route, count }) => [route, count]));
};

test("every screen entry counts its route pattern, never an id or token", () => {
  renderApp();
  fireEvent.click(screen.getByText("workout"));
  fireEvent.click(screen.getByText("other workout"));
  fireEvent.click(screen.getByText("invite"));
  const views = counted();
  expect(views).toEqual({ "/": 1, "/workouts/:id": 2, "/invite/:token": 1 });
  expect(JSON.stringify(views)).not.toMatch(/12|13|secret/);
});

test("opening and closing a sheet does not count", () => {
  renderApp();
  expect(counted()).toEqual({ "/": 1 });
  fireEvent.click(screen.getByText("sheet"));
  expect(screen.getByText("sheet open")).toBeInTheDocument();
  fireEvent.click(screen.getByText("sheet"));
  expect(counted()).toEqual({});
});

test("coming to a screen again counts again", () => {
  renderApp();
  fireEvent.click(screen.getByText("workout"));
  fireEvent.click(screen.getByText("log")); // redirects home
  expect(screen.getByRole("heading", { name: "home" })).toBeInTheDocument();
  expect(counted()["/"]).toBe(2);
});

test("a failing flush is dropped and the app keeps working", () => {
  send.mockImplementation(() => { throw new Error("blocked"); });
  renderApp();
  expect(() => act(() => flushScreens())).not.toThrow();
  fireEvent.click(screen.getByText("workout"));
  expect(screen.getByRole("heading", { name: "workout" })).toBeInTheDocument();
});

test("the same path again under a new history entry counts once (deep-link seed)", () => {
  renderApp();
  fireEvent.click(screen.getByRole("button", { name: "workout" }));
  fireEvent.click(screen.getByRole("button", { name: "workout" }));
  expect(counted()).toEqual({ "/": 1, "/workouts/:id": 1 });
});

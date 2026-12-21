// Test helper: renders the logger and selector pages inside the app's logger routes (App.jsx, ADR 0009)
// and the NavigationProvider, so their URL steps (workout, add, exercise screen) render as in the app.
import { render } from "@testing-library/react";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router-dom";
import ExerciseSelectorPage from "../components/workoutLogger/ExerciseSelectorPage";
import WorkoutLoggerPage from "../components/workoutLogger/WorkoutLoggerPage";
import { Toaster } from "../components/ui/toaster";
import { NavigationProvider } from "../contexts/NavigationContext";

/** The logger's routes as App.jsx has them; `selector` replaces the selector page (e.g. a probe). */
export function loggerRoutes({ selector = <ExerciseSelectorPage /> } = {}) {
  return [
    <Route key="log" path="/log/:draftId" element={<WorkoutLoggerPage />} />,
    <Route key="add" path="/log/:draftId/add" element={selector} />,
    <Route key="exercise" path="/log/:draftId/exercise/:itemKey" element={<WorkoutLoggerPage />} />,
    <Route key="selector" path="/workout/exercise-selector" element={selector} />,
  ];
}

/**
 * `path`: where a MemoryRouter starts (ignored with `browser`, which uses window.location).
 * `routes`: the test's other routes (Route elements); `selector`: see loggerRoutes; `toaster`: add the Toaster.
 */
export function renderLogger(path = "/", { routes = null, selector, browser = false, toaster = true } = {}) {
  const tree = (
    <NavigationProvider seed={false}>
      <Routes>
        {loggerRoutes({ selector })}
        {routes}
      </Routes>
      {toaster && <Toaster />}
    </NavigationProvider>
  );
  return render(browser ? <BrowserRouter>{tree}</BrowserRouter> : <MemoryRouter initialEntries={[path]}>{tree}</MemoryRouter>);
}

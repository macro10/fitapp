import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { getRecap, getRecaps } from "../../../api";
import { toDateKey } from "../../../utils/bodyWeight";
import { dropKept } from "../../../utils/keptPages";
import { RECAPS_KEY, recapKey } from "../../../utils/keptWorkouts";
import { weekDates } from "../../../utils/recap";
import RecapPage from "../RecapPage";
import RecapsPage from "../RecapsPage";

jest.mock("../../../api", () => ({ getRecap: jest.fn(), getRecaps: jest.fn() }));

const MONDAY = "2026-12-07";
const none = { value: 0, usual: null };
const recap = {
  starts_on: MONDAY, ends_on: "2026-12-13", finished: true, lead: { kind: "days", trained_days: 1 },
  workout_days: [MONDAY], trained_days: { value: 1, usual: null }, workouts: { value: 1, usual: null },
  sets: none, volume: none, cardio_seconds: none, records: [], more_records: 0, goals_reached: [],
  habit_goal: null, streak: null, trained_groups: { main: [], secondary: [] }, crew: null,
};
const open = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/recap" element={<RecapsPage />} />
      <Route path="/recap/:monday" element={<RecapPage />} />
      <Route path="/analytics" element={<p>progress</p>} />
    </Routes>
  </MemoryRouter>
);

beforeEach(() => {
  [RECAPS_KEY, recapKey(MONDAY)].forEach(dropKept);
  getRecap.mockReset();
  getRecaps.mockReset();
});

describe("one week", () => {
  test("loads, then shows the week with its dates", async () => {
    getRecap.mockResolvedValue(recap);
    open(`/recap/${MONDAY}`);
    expect(screen.getByRole("status", { name: "Loading your week" })).toBeInTheDocument();
    expect(await screen.findByText("1 day trained")).toBeInTheDocument();
    expect(screen.getByText(weekDates(MONDAY))).toBeInTheDocument();
    expect(getRecap).toHaveBeenCalledWith(MONDAY, toDateKey());
  });

  test("a running week says so far", async () => {
    getRecap.mockResolvedValue({ ...recap, finished: false });
    open(`/recap/${MONDAY}`);
    expect(await screen.findByText(`${weekDates(MONDAY)}, so far`)).toBeInTheDocument();
  });

  test("a week without a recap has nothing here, and back leads to Progress", async () => {
    getRecap.mockRejectedValue({ response: { status: 404 } });
    open(`/recap/${MONDAY}`);
    expect(await screen.findByText("Nothing here for this week.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(await screen.findByText("progress")).toBeInTheDocument();
  });

  test("Retry loads it again after a failure", async () => {
    getRecap.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(recap);
    open(`/recap/${MONDAY}`);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("1 day trained")).toBeInTheDocument();
  });
});

describe("the list", () => {
  test("each week opens its recap", async () => {
    getRecap.mockResolvedValue(recap);
    getRecaps.mockResolvedValue([
      { starts_on: "2026-12-14", finished: false, trained_days: 3, workouts: 4 },
      { starts_on: MONDAY, finished: true, trained_days: 1, workouts: 1 },
    ]);
    open("/recap");
    expect(await screen.findByText("4 workouts · so far")).toBeInTheDocument();
    expect(screen.getByText("3 days trained")).toBeInTheDocument();
    fireEvent.click(screen.getByText("1 workout"));
    expect(await screen.findByText(weekDates(MONDAY))).toBeInTheDocument();
    expect(getRecap).toHaveBeenCalledWith(MONDAY, toDateKey());
  });

  test("says what will be here when there is none yet", async () => {
    getRecaps.mockResolvedValue([]);
    open("/recap");
    expect(await screen.findByText("Weeks you train in are kept here.")).toBeInTheDocument();
  });

  test("Retry after a failure", async () => {
    getRecaps.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
    open("/recap");
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Weeks you train in are kept here.")).toBeInTheDocument();
  });
});

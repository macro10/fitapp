import { act, render, screen } from "@testing-library/react";
import { addDays, format } from "date-fns";
import { RELEASE_MS } from "../../../hooks/useChartTouch";
import { pointer, setBox } from "../../../testUtils/pointer";
import { WeeklySets } from "../WeeklySets";

const day = (n) => format(addDays(new Date(2026, 9, 6), n), "yyyy-MM-dd"); // the last window ends Dec 28
const answer = (sets, goal = 10) => ({
  level: goal ? "normal" : "off",
  goal,
  met: goal ? sets.filter((n) => n >= goal).length : null,
  weeks: sets.map((n, i) => ({ starts_on: day(i * 7), ends_on: day(i * 7 + 6), sets: n })),
});
const SETS = [4, 0, 10, 12, 9.5, 1, 11, 15, 10, 8, 10, 13];
const states = () => screen.getAllByTestId("week-bar").map((bar) => bar.dataset.state);

beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 28, 12)));
afterEach(() => jest.useRealTimers());

test("met weeks are green, exactly at the goal too; the others neutral", () => {
  render(<WeeklySets group="chest" weeklySets={answer(SETS)} />);
  expect(screen.getByRole("heading", { name: "Weekly sets" })).toBeInTheDocument();
  expect(screen.getByText("goal met 7 of 12 weeks")).toBeInTheDocument();
  expect(screen.getByText("Goal 10")).toBeInTheDocument();
  expect(states()).toEqual(SETS.map((n) => (n >= 10 ? "met" : "under")));
  screen.getAllByTestId("week-bar").forEach((bar) =>
    expect(bar.classList.contains("bg-primary")).toBe(bar.dataset.state === "met"));
  expect(screen.getByTestId("goal-line")).toBeInTheDocument();
  expect(screen.getByText("Oct 6")).toBeInTheDocument();
  expect(screen.getByText("Today")).toBeInTheDocument();
});

test("Off: neutral bars, no line, no goal words", () => {
  render(<WeeklySets group="chest" weeklySets={answer(SETS, null)} />);
  expect(screen.getByText("last 12 weeks")).toBeInTheDocument();
  expect(new Set(states())).toEqual(new Set(["under"]));
  expect(screen.queryByTestId("goal-line")).not.toBeInTheDocument();
  expect(screen.queryByText(/goal/i)).not.toBeInTheDocument();
});

test("nothing logged: a sentence and no chart", () => {
  render(<WeeklySets group="chest" weeklySets={answer(Array(12).fill(0))} />);
  expect(screen.getByRole("heading", { name: "Weekly sets" })).toBeInTheDocument();
  expect(screen.getByText("No sets in the last 12 weeks")).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.queryByText(/goal met/)).not.toBeInTheDocument();
});

test("holding and sliding shows a week in place of the text beside the title; release gives it back", () => {
  render(<WeeklySets group="chest" weeklySets={answer(SETS)} />);
  const plot = screen.getByTestId("weekly-sets-plot");
  setBox(plot, { width: 240 });
  pointer(plot, "pointerdown", 150);
  expect(screen.getByText("15 sets, Nov 24 to Nov 30")).toBeInTheDocument();
  expect(screen.getByText("goal met 7 of 12 weeks")).toHaveClass("invisible"); // keeps its room
  pointer(plot, "pointermove", 90);
  expect(screen.getByText("9.5 sets, Nov 3 to Nov 9")).toBeInTheDocument();
  pointer(plot, "pointermove", 110);
  expect(screen.getByText("1 set, Nov 10 to Nov 16")).toBeInTheDocument();
  pointer(plot, "pointerup");
  act(() => jest.advanceTimersByTime(RELEASE_MS));
  expect(screen.queryByText(/1 set,/)).not.toBeInTheDocument();
  expect(screen.getByText("goal met 7 of 12 weeks")).not.toHaveClass("invisible");
});

test("screen readers get one image with the numbers, and no tab stops", () => {
  render(<WeeklySets group="chest" weeklySets={answer(SETS)} />);
  expect(screen.getByRole("img", {
    name: "Chest sets per week from Oct 6 to today: 4, 0, 10, 12, 9.5, 1, 11, 15, 10, 8, 10, 13. Goal 10, met 7 of 12 weeks.",
  })).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

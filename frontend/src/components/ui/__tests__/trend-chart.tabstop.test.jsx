// Charts are read-only pictures: the drawn chart is never a tab stop (Recharts 3 turns its keyboard layer on by default).
// The range control above the exercise chart is the only thing in it the keyboard reaches.
import { fireEvent, render, screen } from "@testing-library/react";
import { TrendChart } from "../trend-chart";
import { ProgressChart } from "../../exercises/ProgressChart";

// jsdom has no layout: give the chart a size so Recharts draws its svg
jest.mock("recharts", () => {
  const actual = jest.requireActual("recharts");
  const { cloneElement: clone } = jest.requireActual("react");
  return { ...actual, ResponsiveContainer: ({ children }) => clone(children, { width: 400, height: 200 }) };
});
beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

const fmt = (v) => `${v} lb`;
const data = [{ x: "2026-07-04", value: 176 }, { x: "2026-08-18", value: 199 }, { x: "2026-09-04", value: 190 }];

test("the drawn chart has no tab stop", () => {
  const { container } = render(<TrendChart label="Est. 1RM" data={data} formatValue={fmt} />);
  expect(container.querySelector("svg.recharts-surface")).not.toBeNull();
  // the svg carries no tabindex; the hidden tooltip box keeps Recharts' -1 (reachable by script only, not by Tab)
  expect(container.querySelectorAll("svg[tabindex], svg [tabindex]")).toHaveLength(0);
  expect([...container.querySelectorAll("[tabindex]")].filter((el) => el.tabIndex >= 0)).toHaveLength(0);
  expect(screen.getByRole("img", { name: /^Est\. 1RM: 3 entries/ })).toBeInTheDocument();
});

test("exercise chart: the range control is the only tab stop and works with the arrow keys", () => {
  const sessions = [
    { workout_day: "2025-12-26", value: 180 },
    { workout_day: "2026-11-20", value: 177 },
    { workout_day: "2026-12-15", value: 177 },
  ];
  const { container } = render(<ProgressChart data={sessions} label="Est. 1RM" unit="lb" formatValue={fmt} today="2026-12-22" />);
  expect(container.querySelector("svg.recharts-surface")).not.toBeNull();

  // one tab stop: the chosen range (roving tabindex); nothing inside the svg
  const stops = [...container.querySelectorAll("[tabindex]")].filter((el) => el.getAttribute("tabindex") === "0");
  const sixMonths = screen.getByRole("radio", { name: "Last 6 months" });
  expect(stops).toEqual([sixMonths]);
  expect(container.querySelectorAll("svg [tabindex], svg[tabindex]")).toHaveLength(0);

  sixMonths.focus();
  fireEvent.keyDown(sixMonths, { key: "ArrowRight" });
  const year = screen.getByRole("radio", { name: "Last year" });
  expect(year).toBeChecked();
  expect(year).toHaveFocus();
  expect(year).toHaveAttribute("tabindex", "0");

  fireEvent.keyDown(year, { key: "End" });
  expect(screen.getByRole("radio", { name: "All time" })).toBeChecked();
  expect(screen.getByRole("img", { name: /^Est\. 1RM, all time: 3 sessions/ })).toBeInTheDocument();
});

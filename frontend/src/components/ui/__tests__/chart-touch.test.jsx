// Every touchable chart: the caption row shows the held point, letting go brings the usual caption back.
import { act, render, screen } from "@testing-library/react";
import { TrendChart } from "../trend-chart";
import { GoalChart } from "../goal-chart";
import { WeekBars } from "../week-bars";
import { ChartCaption } from "../chart-touch";
import { ProgressChart } from "../../exercises/ProgressChart";
import { pointer, setBox } from "../../../testUtils/pointer";
import { RELEASE_MS } from "../../../hooks/useChartTouch";

jest.mock("../../../contexts/NavigationContext", () => ({
  useScreenState: (_key, initial) => jest.requireActual("react").useState(initial),
}));
// jsdom has no layout: give the chart a size so Recharts draws its svg
jest.mock("recharts", () => {
  const actual = jest.requireActual("recharts");
  const { cloneElement: clone } = jest.requireActual("react");
  return { ...actual, ResponsiveContainer: ({ children }) => clone(children, { width: 400, height: 200 }) };
});
beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 28, 12)));
afterEach(() => jest.useRealTimers());

const fmt = (v) => `${v} lb`;
const part = (c, name) => c.querySelector(`[data-part="${name}"]`);
const caption = (c) => part(c, "chart-caption").querySelector("p")?.textContent ?? null;
const plotOf = (c, width = 400) => {
  const plot = part(c, "plot");
  setBox(plot, { width });
  return plot;
};
const letGo = (plot) => {
  pointer(plot, "pointerup");
  act(() => { jest.advanceTimersByTime(RELEASE_MS); });
};

test("trend chart: the nearest point's value and date, then the usual caption again", () => {
  const data = [{ x: "2026-07-04", value: 176 }, { x: "2026-08-18", value: 199 }, { x: "2026-09-04", value: 190 }];
  const { container } = render(<TrendChart label="Body weight" unit="lb" data={data} formatValue={fmt} />);
  const plot = plotOf(container);
  expect(caption(container)).toBeNull();
  pointer(plot, "pointerdown", 60);
  expect(caption(container)).toBe("176 lb, Jul 4");
  expect(part(container, "chart-marker")).toBeInTheDocument();
  expect(screen.getByText("lb")).toBeInTheDocument(); // keeps its room under the held text
  pointer(plot, "pointermove", 399);
  expect(caption(container)).toBe("190 lb, Sep 4");
  letGo(plot);
  expect(caption(container)).toBeNull();
  expect(part(container, "chart-marker")).toBeNull();
  expect(screen.getByRole("img", { name: /^Body weight: 3 entries/ })).toBeInTheDocument();
});

test("trend chart with sessions: both sides of a long gap, and one entry", () => {
  const data = [{ x: "2025-12-26", value: 180 }, { x: "2026-11-20", value: 177 }, { x: "2026-12-15", value: 178 }];
  const { container, rerender } = render(<TrendChart sessions label="Est. 1RM" data={data} formatValue={fmt} />);
  const plot = plotOf(container);
  pointer(plot, "pointerdown", 150);
  expect(caption(container)).toBe("180 lb, Dec 26, 2025");
  pointer(plot, "pointermove", 280);
  expect(caption(container)).toBe("177 lb, Nov 20");
  pointer(plot, "pointermove", 399);
  expect(caption(container)).toBe("178 lb, Dec 15");
  rerender(<TrendChart sessions label="Est. 1RM" data={data.slice(0, 1)} formatValue={fmt} />); // fewer points while held
  expect(caption(container)).toBeNull();
  pointer(plot, "pointerdown", 5);
  expect(caption(container)).toBe("180 lb, Dec 26, 2025");
});

test("a second series is said after the date", () => {
  const { container } = render(
    <TrendChart label="Weekly volume" data={[{ x: "2026-12-14", value: 900, secondary: 300 }]} formatValue={fmt} secondary={{ label: "Average" }} />
  );
  pointer(plotOf(container), "pointerdown", 5);
  expect(caption(container)).toBe("900 lb, Dec 14, Average 300 lb");
});

test("week bars: the bar under the finger, its days and its week", () => {
  const week = (id, dayCount, more) => ({ id, dayCount, goal: 3, met: null, onBreak: false, current: false, ...more });
  const weeks = [week("2026-11-30", 3), week("2026-12-07", 1), week("2026-12-14", 0, { onBreak: true }), week("2026-12-21", 2, { current: true })];
  const { container } = render(<WeekBars weeks={weeks} goal={3} label="Days trained" />);
  const plot = plotOf(container);
  const said = [10, 150, 250, 400].map((x) => {
    pointer(plot, "pointerdown", x);
    return caption(container);
  });
  expect(said).toEqual(["3 days, Nov 30–Dec 6", "1 day, Dec 7–13", "On a Break, Dec 14–20", "2 days, this week so far"]);
  expect(screen.getAllByTestId("week-bar").map((b) => b.className.includes("opacity-40"))).toEqual([true, true, true, false]);
  letGo(plot);
  expect(caption(container)).toBeNull();
  expect(screen.getByRole("img", { name: "Days trained" })).toBeInTheDocument();
});

test("goal chart: the nearest point, also with one point", () => {
  const props = { goal: { value: 200, label: "goal 200" }, projection: null, nowLabel: "185 × 3", label: "To the goal", caption: "Est. 1RM, lb", formatValue: fmt };
  const points = [{ x: "2026-11-01", value: 180 }, { x: "2026-12-01", value: 190 }];
  const { container, rerender } = render(<GoalChart {...props} points={points} />);
  const plot = plotOf(container);
  pointer(plot, "pointerdown", 20);
  expect(caption(container)).toBe("180 lb, Nov 1");
  expect(part(container, "now-label")).toHaveClass("invisible");
  expect(part(container, "chart-marker").children[0].style.left).toBe("3%");
  letGo(plot);
  expect(part(container, "now-label")).not.toHaveClass("invisible");
  expect(screen.getByText("Est. 1RM, lb")).toBeInTheDocument();
  rerender(<GoalChart {...props} points={points.slice(1)} />);
  pointer(plot, "pointerdown", 390);
  expect(caption(container)).toBe("190 lb, Dec 1");
});

test("the marker stands on the held dot, and the usual caption keeps its room", () => {
  const data = [{ x: "2026-07-04", value: 176 }, { x: "2026-08-18", value: 199 }, { x: "2026-09-04", value: 190 }];
  const { container } = render(<TrendChart label="Body weight" unit="lb" data={data} formatValue={fmt} />);
  const plot = plotOf(container);
  pointer(plot, "pointerdown", 399);
  const dot = plot.querySelector('circle[r="4"]'); // the latest value
  const [line, mark] = part(container, "chart-marker").children;
  expect(parseFloat(line.style.left)).toBeCloseTo(+dot.getAttribute("cx"), 1);
  expect(parseFloat(mark.style.left)).toBeCloseTo(+dot.getAttribute("cx"), 1);
  expect(parseFloat(mark.style.top)).toBeCloseTo(+dot.getAttribute("cy"), 1);
  const usual = part(container, "chart-caption").firstChild;
  expect(usual).toHaveTextContent("lb");
  expect(usual).toHaveAttribute("class", "invisible"); // not display: none, which would move the chart
});

test("a point's own words are said while held, with its date", () => {
  const data = [{ x: "2026-11-20", value: 215, label: "170 × 8", spoken: "170 lb × 8" }, { x: "2026-12-15", value: 220 }];
  const { container } = render(<TrendChart sessions label="Est. 1RM" data={data} formatValue={fmt} />);
  const plot = plotOf(container);
  pointer(plot, "pointerdown", 5);
  expect(caption(container)).toBe("170 lb × 8, Nov 20");
  pointer(plot, "pointermove", 399);
  expect(caption(container)).toBe("220 lb, Dec 15");
});

test("new data while a point is held brings the usual caption back; the same data again does not", () => {
  const data = [{ x: "2026-07-04", value: 176 }, { x: "2026-08-18", value: 199 }, { x: "2026-09-04", value: 190 }];
  const chart = (d) => <TrendChart label="Body weight" data={d} formatValue={fmt} />;
  const { container, rerender } = render(chart(data));
  const plot = plotOf(container);
  pointer(plot, "pointerdown", 399);
  rerender(chart(data.map((d) => ({ ...d }))));
  expect(caption(container)).toBe("190 lb, Sep 4");
  rerender(chart([...data, { x: "2026-12-20", value: 185 }]));
  expect(caption(container)).toBeNull();
  expect(part(container, "chart-marker")).toBeNull();
  pointer(plot, "pointermove", 399);
  expect(caption(container)).toBe("185 lb, Dec 20");
});

test("week bars and goal chart let go of the point when their data changes", () => {
  const week = (id, dayCount) => ({ id, dayCount, goal: 3, met: null, onBreak: false, current: false });
  const bars = render(<WeekBars weeks={[week("2026-12-07", 1)]} goal={3} label="Days trained" />);
  pointer(plotOf(bars.container), "pointerdown", 10);
  expect(caption(bars.container)).toBe("1 day, Dec 7–13");
  bars.rerender(<WeekBars weeks={[week("2026-12-14", 2)]} goal={3} label="Days trained" />);
  expect(caption(bars.container)).toBeNull();

  const props = { goal: { value: 200, label: "goal 200" }, projection: null, label: "To the goal", caption: "Est. 1RM, lb", formatValue: fmt };
  const goal = render(<GoalChart {...props} points={[{ x: "2026-11-01", value: 180 }]} />);
  pointer(plotOf(goal.container), "pointerdown", 10);
  expect(caption(goal.container)).toBe("180 lb, Nov 1");
  goal.rerender(<GoalChart {...props} points={[{ x: "2026-11-08", value: 185 }]} />);
  expect(caption(goal.container)).toBeNull();
});

test("exercise chart: a held point reads in its short form, the summary keeps the spoken words", () => {
  const data = [{ workout_day: "2026-12-29", value: 257.5, label: "BW + 127.5 × 11", held: "BW + 127.5 lb × 11", spoken: "body weight + 127.5 lb × 11" }];
  const { container } = render(<ProgressChart data={data} label="Load" unit="lb" formatValue={fmt} today="2026-12-29" />);
  pointer(plotOf(container), "pointerdown", 5);
  expect(caption(container)).toBe("BW + 127.5 lb × 11, Dec 29");
  expect(screen.getByRole("img", { name: /body weight \+ 127\.5 lb × 11/ })).toBeInTheDocument();
});

test("a long value is cut before its date, which stays whole", () => {
  const { container } = render(<ChartCaption held="BW + 1,234.5 lb × 100" date="Dec 27, 2024" more="Average 1,234.5 lb">lb</ChartCaption>);
  expect(caption(container)).toBe("BW + 1,234.5 lb × 100, Dec 27, 2024, Average 1,234.5 lb");
  expect(screen.getByText("BW + 1,234.5 lb × 100")).toHaveClass("min-w-0", "truncate");
  const date = screen.getByText(", Dec 27, 2024");
  expect(date).toHaveClass("shrink-0");
  expect(date).not.toHaveClass("truncate");
  expect(date.parentElement).not.toHaveClass("truncate"); // the row itself cuts nothing
});

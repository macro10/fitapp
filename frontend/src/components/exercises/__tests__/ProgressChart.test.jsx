import { fireEvent, render, screen } from "@testing-library/react";
import { ProgressChart } from "../ProgressChart";
import { TrendChart } from "../../ui/trend-chart";

// dates are worded against today's year
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 12)));
afterEach(() => jest.useRealTimers());

// jsdom has no layout: give the chart a fixed size so recharts draws it
jest.mock("recharts", () => {
  const actual = jest.requireActual("recharts");
  const { cloneElement: clone } = jest.requireActual("react");
  return { ...actual, ResponsiveContainer: ({ children }) => clone(children, { width: 400, height: 200 }) };
});
beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

const fmt = (v) => `${v} lb`;
const TODAY = "2026-12-22";
const s = (workout_day, value) => ({ workout_day, value });
const stale = [s("2025-12-26", 180), s("2026-11-20", 177), s("2026-12-01", 170), s("2026-12-15", 177)];
const chart = (props) => render(<ProgressChart data={stale} label="Est. 1RM" unit="lb" formatValue={fmt} today={TODAY} {...props} />);
const circles = (c) => [...c.querySelectorAll(".recharts-line circle")];
const num = (el, attr) => Number(el.getAttribute(attr));
const showAll = () => fireEvent.click(screen.getByRole("radio", { name: "All time" }));
const curves = (c) => [...c.querySelectorAll(".recharts-line-curve")].map((p) => p.getAttribute("d"));

test("6M by default: straight segments, one dot per session", () => {
  const { container } = chart();
  expect(screen.getByRole("radio", { name: "Last 6 months" })).toBeChecked();
  expect(screen.getByRole("img", { name: "Est. 1RM, last 6 months: 3 sessions, Nov 20 to Dec 15, from 177 lb to 177 lb, best 177 lb, no sessions for 11 months before Nov 20" })).toBeInTheDocument();
  const d = curves(container);
  expect(d).toHaveLength(1);
  expect(d[0]).toMatch(/^M[\d.,-]+(L[\d.,-]+){2}$/); // no curve commands: the low in the middle is a real session
  expect(container.querySelectorAll(".recharts-line circle")).toHaveLength(3);
});

test("All shows the long gap dashed with its length; the range names the summary", () => {
  const { container } = chart();
  fireEvent.click(screen.getByRole("radio", { name: "All time" }));
  expect(screen.getByRole("img", { name: /^Est\. 1RM, all time: 4 sessions, Dec 26, 2025 to Dec 15, .*no sessions for 11 months before Nov 20$/ })).toBeInTheDocument();
  expect(curves(container)).toHaveLength(2); // the solid line stops at the gap
  const gap = container.querySelector(".recharts-reference-line-line");
  expect(gap).toHaveAttribute("stroke-dasharray", "4 4");
  expect(screen.getByText("11 mo")).toBeInTheDocument();
});

test("a short gap stays solid", () => {
  const { container } = chart({ data: stale.slice(1) });
  expect(container.querySelector(".recharts-reference-line")).toBeNull();
  expect(screen.queryByText(/ mo$/)).toBeNull();
});

test("an empty range falls back to the smallest one with sessions", () => {
  chart({ data: [s("2026-03-01", 150)] });
  expect(screen.getByRole("radio", { name: "Last year" })).toBeChecked();
  expect(screen.getByRole("img", { name: /^Est\. 1RM, last year: 1 session, / })).toBeInTheDocument();
});

test("range targets are 44 px and the chart has nothing to tap", () => {
  const { container } = chart();
  screen.getAllByRole("radio").forEach((r) => expect(r.className).toMatch(/min-h-\[44px\]/));
  expect(screen.getByRole("img").querySelector("a, button")).toBeNull();
  expect(container.querySelectorAll("a")).toHaveLength(0);
});

test("reference line: named above the chart, not inside the plot", () => {
  const { container } = chart({ reference: { value: 177, label: "Current" } });
  const name = screen.getByText("Current");
  expect(container.querySelector(".recharts-wrapper").contains(name)).toBe(false);
  expect(container.querySelector(".recharts-reference-line-line")).toHaveAttribute("stroke-dasharray", "4 4");
  expect(container.querySelector(".recharts-reference-line text")).toBeNull();
});

test("without the new props the shared chart keeps its smooth line and single dot", () => {
  const data = stale.map((p) => ({ x: p.workout_day, value: p.value }));
  const { container } = render(<TrendChart label="Body weight" data={data} formatValue={fmt} />);
  expect(curves(container)[0]).toMatch(/C/);
  expect(container.querySelectorAll(".recharts-line circle")).toHaveLength(1);
  expect(container.querySelector(".recharts-reference-line")).toBeNull();
  expect(screen.getByRole("img", { name: /^Body weight: 4 entries, / })).toBeInTheDocument();
});

describe("inside the app's navigation", () => {
  const { act } = jest.requireActual("@testing-library/react");
  const { MemoryRouter, Route, Routes } = jest.requireActual("react-router-dom");
  const { NavigationProvider, useNav } = jest.requireActual("../../../contexts/NavigationContext");
  let nav;
  function Probe() {
    nav = useNav();
    return null;
  }

  test("the chosen range is kept when coming back to the page", async () => {
    render(
      <MemoryRouter initialEntries={["/exercises/1"]}>
        <NavigationProvider>
          <Probe />
          <Routes>
            <Route path="/exercises/1" element={<ProgressChart data={stale} label="Est. 1RM" unit="lb" formatValue={fmt} today={TODAY} />} />
            <Route path="*" element={<p>workout</p>} />
          </Routes>
        </NavigationProvider>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole("radio", { name: "All time" }));
    await act(async () => { nav.go("/workouts/5"); });
    expect(screen.getByText("workout")).toBeInTheDocument();
    await act(async () => { nav.back(); });
    expect(await screen.findByRole("radio", { name: "All time" })).toBeChecked();
    expect(screen.getByText("11 mo")).toBeInTheDocument();
  });
});

test("a run draws dots only for its own sessions (no stray dot at the top for the other run's last point)", () => {
  const { container } = chart();
  fireEvent.click(screen.getByRole("radio", { name: "All time" }));
  const circles = [...container.querySelectorAll(".recharts-line circle")];
  expect(circles).toHaveLength(4);
  circles.forEach((c) => expect(c.getAttribute("cy")).not.toBeNull());
});

test("All: the x axis is time, so an 11 month gap is as wide as 11 months; ticks are dates", () => {
  const { container } = chart();
  showAll();
  const [a, b, c, d] = circles(container).map((n) => num(n, "cx"));
  expect((b - a) / (c - b)).toBeCloseTo(329 / 11, 0); // Dec 26 -> Nov 20 is 329 days, Nov 20 -> Dec 1 is 11
  expect((d - c) / (c - b)).toBeCloseTo(14 / 11, 1);
  const ticks = [...container.querySelectorAll(".recharts-xAxis .recharts-cartesian-axis-tick-value")].map((n) => n.textContent);
  expect(ticks.length).toBeGreaterThan(1);
  ticks.forEach((text) => expect(text).toMatch(/^[A-Z][a-z]{2} \d/));
});

test("two sessions on one day both draw, and the gap segment joins the right sessions", () => {
  const before = [s("2025-12-26", 180), s("2026-11-20", 170), s("2026-11-20", 177), s("2026-12-15", 175)];
  const { container, unmount } = chart({ data: before });
  showAll();
  let dots = circles(container);
  expect(dots).toHaveLength(4);
  expect(num(dots[1], "cx")).toBeCloseTo(num(dots[2], "cx"));
  expect(num(dots[1], "cy")).not.toBeCloseTo(num(dots[2], "cy"));
  let gap = container.querySelector(".recharts-reference-line-line");
  expect(num(gap, "x1")).toBeCloseTo(num(dots[0], "cx"));
  expect(num(gap, "x2")).toBeCloseTo(num(dots[1], "cx"));
  expect(num(gap, "y2")).toBeCloseTo(num(dots[1], "cy"));
  unmount();

  const after = [s("2026-01-05", 170), s("2026-01-05", 177), s("2026-12-15", 175)];
  const second = chart({ data: after });
  showAll();
  dots = circles(second.container);
  expect(dots).toHaveLength(3);
  gap = second.container.querySelector(".recharts-reference-line-line");
  expect(num(gap, "x1")).toBeCloseTo(num(dots[1], "cx"));
  expect(num(gap, "y1")).toBeCloseTo(num(dots[1], "cy")); // from the day's later session, not its first
  expect(num(gap, "x2")).toBeCloseTo(num(dots[2], "cx"));
});

test("a range without sessions is shown disabled, and the range drawn is the selected one", () => {
  chart({ data: [s("2026-03-01", 150)] });
  const six = screen.getByRole("radio", { name: "Last 6 months" });
  const year = screen.getByRole("radio", { name: "Last year" });
  expect(six).toHaveAttribute("aria-disabled", "true");
  expect(six.className).toMatch(/min-h-\[44px\]/);
  expect(year).toBeChecked();
  expect(year).not.toHaveAttribute("aria-disabled");
  expect(screen.getByRole("radio", { name: "All time" })).not.toHaveAttribute("aria-disabled");
  fireEvent.click(six);
  expect(year).toBeChecked();
  fireEvent.keyDown(year, { key: "ArrowLeft" }); // skips the disabled 6M
  expect(screen.getByRole("radio", { name: "All time" })).toBeChecked();
});

test("with sessions in every range nothing is disabled", () => {
  chart();
  screen.getAllByRole("radio").forEach((r) => expect(r).not.toHaveAttribute("aria-disabled"));
});

test("a long gap that ends at the range start is hinted at the first session", () => {
  chart();
  expect(screen.getByText("after 11 mo")).toBeInTheDocument();
  showAll(); // the gap itself is drawn now
  expect(screen.queryByText("after 11 mo")).toBeNull();
  expect(screen.getByText("11 mo")).toBeInTheDocument();
});

test("cardio distance chart: range control and a dot per session, no reference line", () => {
  const { container } = chart({ data: [s("2026-11-20", 3), s("2026-12-15", 5)], label: "Distance", unit: "km", formatValue: (v) => `${v} km` });
  expect(screen.getAllByRole("radio")).toHaveLength(3);
  expect(screen.getByRole("radiogroup", { name: "Distance chart range" })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /^Distance, last 6 months: 2 sessions, .*from 3 km to 5 km, best 5 km$/ })).toBeInTheDocument();
  expect(circles(container)).toHaveLength(2);
  expect(container.querySelector(".recharts-reference-line")).toBeNull();
});

test("points with a label: the first and last shown dot are labelled, and the summary speaks the sets", () => {
  const sets = [
    { workout_day: "2026-11-20", value: 170, label: "170 × 8", spoken: "170 lb × 8" },
    { workout_day: "2026-12-01", value: 180, label: "180 × 8", spoken: "180 lb × 8" },
    { workout_day: "2026-12-15", value: 195, label: "195 × 8", spoken: "195 lb × 8" },
  ];
  render(<ProgressChart data={sets} label="Best set" unit="lb" formatValue={fmt} today={TODAY} />);
  expect(screen.getByText("170 × 8")).toBeInTheDocument();
  expect(screen.getByText("195 × 8")).toBeInTheDocument();
  expect(screen.queryByText("180 × 8")).not.toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Best set, last 6 months: 3 sessions, Nov 20 to Dec 15, from 170 lb × 8 to 195 lb × 8, best 195 lb" })).toBeInTheDocument();
});

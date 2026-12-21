import { render, screen } from "@testing-library/react";
import { TrendChart, plainTick, trendSummary } from "../trend-chart";

const fmt = (v) => `${v} lb`;
const data = [{ x: "2026-07-04", value: 176 }, { x: "2026-08-18", value: 199 }, { x: "2026-09-04", value: 190 }];

test("summary names span, change and best", () => {
  expect(trendSummary(data, { label: "Est. 1RM", formatValue: fmt, formatX: (x) => x }))
    .toBe("Est. 1RM: 3 entries, 2026-07-04 to 2026-09-04, from 176 lb to 190 lb, best 199 lb");
  expect(trendSummary(data.slice(0, 1), { label: "Est. 1RM", formatValue: fmt, formatX: (x) => x, average: 180 }))
    .toBe("Est. 1RM: 1 entry, 2026-07-04, 176 lb, best 176 lb, average 180 lb");
});

test("one image named by its summary", () => {
  render(<TrendChart label="Est. 1RM" data={data} formatValue={fmt} />);
  expect(screen.getByRole("img", { name: /^Est\. 1RM: 3 entries/ })).toBeInTheDocument();
});

test("loading and empty states", () => {
  const { rerender } = render(<TrendChart label="Body weight" data={[]} loading formatValue={fmt} />);
  expect(screen.getByRole("status", { name: "Loading Body weight" })).toBeInTheDocument();
  rerender(<TrendChart label="Body weight" data={[]} formatValue={fmt} />);
  expect(screen.getByText("No Body weight yet")).toBeInTheDocument();
  rerender(<TrendChart label="Body weight" data={[]} formatValue={fmt} empty="Log a weigh-in" />);
  expect(screen.getByText("Log a weigh-in")).toBeInTheDocument();
});

test("ticks are numbers only; the unit is shown once", () => {
  expect([plainTick(185), plainTick(5.25), plainTick(12450), plainTick(31200, true), plainTick(16000, true)])
    .toEqual(["185", "5.3", "12,450", "31.2k", "16k"]);
  render(<TrendChart label="Est. 1RM" unit="lb" data={data} formatValue={fmt} />);
  expect(screen.getAllByText("lb")).toHaveLength(1);
});

test("a secondary series joins the summary and the legend", () => {
  const rows = data.map((d, i) => ({ ...d, secondary: 100 + i }));
  expect(trendSummary(rows, { label: "Weekly volume", formatValue: fmt, formatX: (x) => x, secondaryLabel: "Average per workout" }))
    .toMatch(/, Average per workout from 100 lb to 102 lb$/);
  render(<TrendChart label="Weekly volume" data={rows} formatValue={fmt} secondary={{ label: "Average per workout" }} />);
  expect(screen.getByText("Average per workout")).toBeInTheDocument();
});

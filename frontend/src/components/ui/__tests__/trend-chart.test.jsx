import { render, screen } from "@testing-library/react";
import { TrendChart, labelPlace, labelsUnder, niceScale, plainTick, trendSummary } from "../trend-chart";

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

const evenlySpaced = (ticks) => new Set(ticks.slice(1).map((t, i) => +(t - ticks[i]).toFixed(6))).size === 1;

test("y ticks are evenly spaced, nicely rounded and cover every value", () => {
  const bw = niceScale([181.4, 183.2, 179.8, 184.6]); // body weight: uneven ticks before
  expect(bw.ticks).toEqual([178, 180, 182, 184, 186]);
  for (const values of [[181.4, 183.2, 179.8, 184.6], [16200, 31200, 0, 24000], [5.2, 5.25], [176, 199, 190], [0.4, 12.6]]) {
    const { ticks, domain } = niceScale(values);
    expect(evenlySpaced(ticks)).toBe(true);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.length).toBeLessThanOrEqual(6);
    expect(domain).toEqual([ticks[0], ticks[ticks.length - 1]]);
    expect(domain[0]).toBeLessThanOrEqual(Math.min(...values));
    expect(domain[1]).toBeGreaterThanOrEqual(Math.max(...values));
    const step = ticks[1] - ticks[0];
    expect([1, 2, 2.5, 5]).toContain(+(step / 10 ** Math.floor(Math.log10(step))).toFixed(6));
  }
});

test("a volume-like scale starts at 0; a single value still gets a range", () => {
  expect(niceScale([16200, 31200, 24000], { zero: true }).ticks[0]).toBe(0);
  expect(niceScale([16200, 31200, 0, 24000]).ticks[0]).toBe(0); // the 0 week stays inside
  const one = niceScale([185]);
  expect(one.domain[0]).toBeLessThan(185);
  expect(one.domain[1]).toBeGreaterThan(185);
  expect(niceScale([0], { zero: true }).domain).toEqual([0, 1]);
  expect(niceScale([5, null, 9]).domain[1]).toBeGreaterThanOrEqual(9);
});

test("the secondary series is part of the summary even with empty weeks", () => {
  const rows = [{ x: "a", value: 0, secondary: null }, { x: "b", value: 10, secondary: 5 }, { x: "c", value: 12, secondary: 6 }];
  expect(trendSummary(rows, { label: "Total volume", formatValue: fmt, formatX: (x) => x, secondaryLabel: "Average per workout" }))
    .toMatch(/Average per workout from 5 lb to 6 lb$/);
});

describe("labelPlace: the first and last point labels clear the line", () => {
  const v = (...values) => values.map((value) => ({ value }));
  test("first point: under and right of the dot when the line rises from it, above it otherwise", () => {
    expect(labelPlace(v(155, 160, 195), 0)).toEqual({ dx: 8, dy: 16, anchor: "start" });
    expect(labelPlace(v(150, 135, 140), 0)).toEqual({ dx: 0, dy: -10, anchor: "start" });
    expect(labelPlace(v(150, 150), 0)).toEqual({ dx: 0, dy: -10, anchor: "start" });
  });
  test("last point: above and left of the dot, under it when the line falls into it; always growing leftwards", () => {
    expect(labelPlace(v(155, 160, 195), 2)).toEqual({ dx: -6, dy: -10, anchor: "end" });
    expect(labelPlace(v(155, 160, 150), 2)).toEqual({ dx: -8, dy: 16, anchor: "end" });
    expect(labelPlace(v(155), 0)).toEqual({ dx: -6, dy: -10, anchor: "end" });
  });
});

describe("a label under the lowest point clears the x-axis", () => {
  const v = (...values) => values.map((value) => ({ value, label: `${value} × 10` }));
  const share = (value, [lo, hi]) => (value - lo) / (hi - lo);
  test("labelsUnder: the values of the end points whose label is written under them", () => {
    expect(labelsUnder(v(100, 120))).toEqual([100]);
    expect(labelsUnder(v(120, 100))).toEqual([100]); // falls into the last point
    expect(labelsUnder(v(150, 135, 140))).toEqual([]);
    expect(labelsUnder([{ value: 100 }, { value: 120 }])).toEqual([]); // no labels, no room needed
  });
  test("niceScale keeps room under such a point", () => {
    expect(niceScale([100, 120]).domain[0]).toBe(100); // unchanged without labels
    for (const values of [[100, 120], [100, 101], [185, 247], [40, 42.5, 45], [1000, 4000]]) {
      const { ticks, domain } = niceScale(values, { under: [values[0]] });
      expect(share(values[0], domain)).toBeGreaterThanOrEqual(0.15);
      const steps = ticks.slice(1).map((t, i) => +(t - ticks[i]).toFixed(6));
      expect(new Set(steps).size).toBe(1); // still even
    }
    expect(niceScale([102, 120], { under: [102] }).domain[0]).toBe(90); // room is added only where it is missing
    expect(niceScale([109, 120], { under: [109] }).domain[0]).toBe(105);
  });
});

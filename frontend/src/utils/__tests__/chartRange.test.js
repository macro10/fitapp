import { gapLabel, longGaps, pointsInRange, rangeStart, usableRange } from "../chartRange";

const p = (x, value = 100) => ({ x, value });
const TODAY = "2026-12-22";

test("range starts count months back from today", () => {
  expect(rangeStart(TODAY, 6)).toBe("2026-06-22");
  expect(rangeStart(TODAY, 12)).toBe("2025-12-22");
  expect(rangeStart("2026-03-31", 6)).toBe("2025-09-31");
  expect(rangeStart(TODAY, null)).toBe("");
});

test("points are cut to the range, the start day included", () => {
  const points = [p("2025-12-26"), p("2026-06-21"), p("2026-06-22"), p("2026-12-01")];
  expect(pointsInRange(points, "6m", TODAY).map((d) => d.x)).toEqual(["2026-06-22", "2026-12-01"]);
  expect(pointsInRange(points, "1y", TODAY)).toHaveLength(4);
  expect(pointsInRange(points, "all", TODAY)).toHaveLength(4);
});

test("an empty range falls back to the smallest one with points", () => {
  expect(usableRange([p("2026-12-01")], "6m", TODAY)).toBe("6m");
  expect(usableRange([p("2026-03-01")], "6m", TODAY)).toBe("1y");
  expect(usableRange([p("2024-03-01")], "6m", TODAY)).toBe("all");
  expect(usableRange([p("2024-03-01")], "1y", TODAY)).toBe("all");
  expect(usableRange([], "6m", TODAY)).toBe("6m");
});

test("a gap of 8 weeks or more is long; shorter ones are not", () => {
  const points = [p("2025-12-26"), p("2026-11-20"), p("2026-12-01"), p("2027-01-25"), p("2027-03-22")];
  expect(longGaps(points)).toEqual([{ from: 0, to: 1, days: 329 }, { from: 3, to: 4, days: 56 }]);
  expect(longGaps([p("2026-11-01"), p("2026-12-26")])).toEqual([]); // 55 days
});

test("gap labels", () => {
  expect([gapLabel(56), gapLabel(329), gapLabel(700), gapLabel(800)]).toEqual(["2 mo", "11 mo", "23 mo", "2 yr"]);
  expect([gapLabel(30, true), gapLabel(329, true), gapLabel(800, true)]).toEqual(["1 month", "11 months", "2 years"]);
});

test("day numbers and day keys round-trip; ticks spread from the first to the last day", () => {
  const { dayKey, dayNumber, dayTicks } = require("../chartRange");
  expect(dayKey(dayNumber("2026-03-08"))).toBe("2026-03-08"); // a US clock-change day
  expect(dayNumber("2026-12-15") - dayNumber("2025-12-26")).toBe(354);
  expect(dayTicks(100, 400)).toEqual([100, 200, 300, 400]);
  expect(dayTicks(100, 102)).toEqual([100, 101, 102]);
  expect(dayTicks(100, 100)).toEqual([100]);
});

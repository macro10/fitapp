import { barHeights, heldWeekText, isMet, setsText, weekAt, weeklySetsStatus, weeklySetsSummary } from "../weeklySets";

const NOW = new Date(2026, 11, 28, 12);
const week = (sets, starts_on = "2026-11-24", ends_on = "2026-11-30") => ({ sets, starts_on, ends_on });

test("sets in words", () => {
  expect([0, 1, 9.5, 15].map(setsText)).toEqual(["0 sets", "1 set", "9.5 sets", "15 sets"]);
});

test("a week meets the goal from exactly the goal on; without a goal none does", () => {
  expect([9.5, 10, 10.5].map((sets) => isMet(week(sets), 10))).toEqual([false, true, true]);
  expect(isMet(week(20), null)).toBe(false);
});

test("the text beside the title", () => {
  const weeks = Array(12).fill(week(3));
  expect(weeklySetsStatus({ goal: 10, met: 9, weeks })).toBe("goal met 9 of 12 weeks");
  expect(weeklySetsStatus({ goal: 10, met: 1, weeks })).toBe("goal met 1 of 12 weeks");
  expect(weeklySetsStatus({ goal: null, met: null, weeks })).toBe("last 12 weeks");
});

test("a held week: its sets and both dates, never a year, so that the line always fits", () => {
  expect(heldWeekText(week(15))).toBe("15 sets, Nov 24 to Nov 30");
  expect(heldWeekText(week(1, "2025-11-24", "2025-11-30"))).toBe("1 set, Nov 24 to Nov 30");
  expect(heldWeekText(week(10.5, "2026-12-29", "2027-01-04"))).toBe("10.5 sets, Dec 29 to Jan 4");
});

test("heights are zero based, with room above the tallest bar and the goal line", () => {
  const tall = barHeights([week(5), week(20), week(0)], 10, 100);
  expect(tall.bars[1]).toBeLessThan(90);
  expect(tall.bars[1]).toBeCloseTo(4 * tall.bars[0], -1);
  expect(tall.goal).toBeCloseTo(tall.bars[1] / 2, -1);
  expect(tall.bars[2]).toBe(3);
  expect(barHeights([week(2)], 10, 100).goal).toBeLessThan(90);
  expect(barHeights([week(0.5), week(40)], null, 100)).toEqual({ bars: [6, expect.any(Number)], goal: null });
});

test("a bar and the line are level when the week is exactly at the goal", () => {
  const { bars, goal } = barHeights([week(10), week(13)], 10, 132);
  expect(bars[0]).toBe(goal);
});

test("the week under the finger, kept inside the plot", () => {
  expect([-5, 0, 19, 20, 239, 400].map((px) => weekAt(px, 240, 12))).toEqual([0, 0, 0, 1, 11, 11]);
});

test("the summary has every number", () => {
  const weeks = [week(4, "2026-12-03", "2026-12-09"), week(9.5, "2026-12-10", "2026-12-16")];
  expect(weeklySetsSummary("chest", { goal: 10, met: 0, weeks }, NOW))
    .toBe("Chest sets per week from Dec 3 to today: 4, 9.5. Goal 10, met 0 of 2 weeks.");
  expect(weeklySetsSummary("chest", { goal: null, met: null, weeks }, NOW))
    .toBe("Chest sets per week from Dec 3 to today: 4, 9.5.");
});

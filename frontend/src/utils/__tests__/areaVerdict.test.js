import { AREA_GROUPS, areaChartSummary, areaSubline, areaVerdict, showsStartButton, shownUsual } from "../areaVerdict";

describe("areaVerdict", () => {
  it.each([
    ["above", "More than your usual"],
    ["usual", "About your usual"],
    ["less", "Less than your usual"],
    ["resting", "Resting"],
    ["none", "Not trained yet"],
    ["new", "Just getting started"],
  ])("%s reads %s", (state, words) => {
    expect(areaVerdict(state)).toBe(words);
  });

  it("has no words for a state it does not know", () => {
    expect(areaVerdict("soon")).toBe("");
    expect(areaVerdict(undefined)).toBe("");
  });
});

describe("areaSubline", () => {
  it("names the sets of the last 7 days and the usual", () => {
    expect(areaSubline({ recent_sets: 6, usual_sets: 4 })).toBe("6 sets in the last 7 days · you usually do 4");
    expect(areaSubline({ recent_sets: 1, usual_sets: 2.5 })).toBe("1 set in the last 7 days · you usually do 3");
    expect(areaSubline({ recent_sets: 10.5, usual_sets: 4.9 })).toBe("10.5 sets in the last 7 days · you usually do 5");
    expect(areaSubline({ recent_sets: 0, usual_sets: 3 })).toBe("0 sets in the last 7 days · you usually do 3");
  });

  it("drops the second half without a usual", () => {
    expect(areaSubline({ recent_sets: 4.5, usual_sets: null })).toBe("4.5 sets in the last 7 days");
    expect(areaSubline({ recent_sets: 0, usual_sets: 0 })).toBe("0 sets in the last 7 days");
  });
});

describe("showsStartButton", () => {
  it.each([["less", true], ["none", true], ["above", false], ["usual", false], ["resting", false], ["new", false]])(
    "%s: %s", (state, shown) => {
      expect(showsStartButton(state)).toBe(shown);
    });
});

it("knows the six areas", () => {
  expect(AREA_GROUPS).toEqual(["chest", "back", "shoulders", "arms", "legs", "core"]);
});

describe('areaChartSummary', () => {
  const weeks = [3, 3, 3, 3, 3, 6, 6, 6].map((sets, i) => ({ ends_on: `2026-11-0${i + 1}`, sets }));
  it('lists the weeks oldest first, then the last 7 days and the usual', () => {
    expect(areaChartSummary({ weeks, usual_sets: 4 })).toBe(
      'Sets per week for the last 8 weeks, oldest first: 3, 3, 3, 3, 3, 6, 6. Last 7 days: 6. Your usual is 4.'
    );
  });
  it('leaves the usual out when there is none', () => {
    expect(areaChartSummary({ weeks, usual_sets: null })).toBe(
      'Sets per week for the last 8 weeks, oldest first: 3, 3, 3, 3, 3, 6, 6. Last 7 days: 6.'
    );
    expect(areaChartSummary({ weeks, usual_sets: 0 })).not.toMatch(/usual/);
  });
});

describe('shownUsual', () => {
  it('is a whole number of sets, never 0, and nothing without a usual', () => {
    expect([4.9, 2.5, 4, 0.3].map(shownUsual)).toEqual([5, 3, 4, 1]);
    expect([null, undefined, 0].map(shownUsual)).toEqual([null, null, null]);
  });
  it('is what the chart summary reads out, next to the real sets', () => {
    const weeks = [{ ends_on: '2025-12-01', sets: 4.5 }, { ends_on: '2025-12-08', sets: 10.5 }];
    expect(areaChartSummary({ weeks, usual_sets: 4.9 })).toBe(
      'Sets per week for the last 2 weeks, oldest first: 4.5. Last 7 days: 10.5. Your usual is 5.'
    );
  });
});

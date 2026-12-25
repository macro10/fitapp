import {
  AREA_GROUPS, areaChartSummary, areaSessionsTitle, areaSubline, areaVerdict, lastSessionLine, showsStartButton, shownUsual, sessionsNote, sessionsToggleLabel } from "../areaVerdict";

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

describe("lastSessionLine", () => {
  it.each([
    [{ direction: "more", percent: 6 }, "Last session: 6% more than the one before"],
    [{ direction: "less", percent: 8 }, "Last session: 8% less than the one before"],
    [{ direction: "same", percent: 2 }, "Last session: about the same as the one before"],
    [{ direction: "same", percent: 0 }, "Last session: about the same as the one before"],
  ])("%j reads %s", (verdict, line) => {
    expect(lastSessionLine(verdict)).toBe(line);
  });

  it.each([[null], [undefined], [{ direction: "sideways", percent: 3 }]])("says nothing for %j", (verdict) => {
    expect(lastSessionLine(verdict)).toBeNull();
  });
});

describe("areaSessionsTitle", () => {
  it("names the group", () => {
    expect(areaSessionsTitle("chest")).toBe("Chest sessions");
  });
});

describe('sessions list: honest about how many there are', () => {
  test('all listed: "Show all N" with the total, no note', () => {
    expect(sessionsToggleLabel(5, 5)).toBe('Show all 5');
    expect(sessionsToggleLabel(20, 20)).toBe('Show all 20');
    expect(sessionsNote(20, 20)).toBeNull();
  });
  test('more than listed: "Show latest 20" and a note with the total', () => {
    expect(sessionsToggleLabel(20, 37)).toBe('Show latest 20');
    expect(sessionsNote(20, 37)).toBe('Latest 20 of 37 sessions');
  });
  test('an answer without a total counts the listed ones', () => {
    expect(sessionsToggleLabel(5, undefined)).toBe('Show all 5');
    expect(sessionsNote(5, undefined)).toBeNull();
  });
});

describe("area lifts wording", () => {
  const { areaLiftsTitle, areaOfExercise, bestSetLine, liftRowLabel, trendWord } = require("../areaVerdict");
  const now = new Date(2026, 11, 16);

  it("titles the card with the group", () => {
    expect(areaLiftsTitle("chest")).toBe("Chest lifts");
  });

  it.each([
    [{ weight: 195, weight_unit: "lb", reps: 8, uses_body_weight: false }, "lb", "195 lb × 8"],
    [{ weight: 60, weight_unit: "kg", reps: 5, uses_body_weight: false }, "kg", "60 kg × 5"],
    [{ weight: 100, weight_unit: "kg", reps: 5, uses_body_weight: false }, "lb", "220.5 lb × 5"],
    [{ weight: 0, weight_unit: "lb", reps: 10, uses_body_weight: true }, "lb", "10 × BW"],
    [{ weight: 25, weight_unit: "lb", reps: 10, uses_body_weight: true }, "lb", "10 × BW + 25 lb"],
  ])("best set %j in %s reads %s", (set, unit, line) => {
    expect(bestSetLine(set, unit)).toBe(line);
  });

  it("no best set, no line", () => {
    expect(bestSetLine(null, "lb")).toBe("");
    expect(bestSetLine(undefined, "kg")).toBe("");
  });

  it.each([
    ["rising", "Rising"],
    ["stalled", "Steady"],
    ["falling", "Easing"],
    ["unknown", null],
    [undefined, null],
  ])("trend %s reads %s", (trend, word) => {
    expect(trendWord({ trend, last_done: "2026-12-10" }, now)).toBe(word);
  });

  it("an old lift says since when, with the year when it is not this one", () => {
    expect(trendWord({ trend: "old", last_done: "2026-08-31" }, now)).toBe("Not since Aug");
    expect(trendWord({ trend: "old", last_done: "2026-10-01" }, now)).toBe("Not since Oct");
    expect(trendWord({ trend: "old", last_done: "2026-11-20" }, new Date(2027, 0, 20))).toBe("Not since Nov 2026");
    expect(trendWord({ trend: "old", last_done: null }, now)).toBeNull();
  });

  it("names a row for screen readers, leaving out what is missing", () => {
    expect(liftRowLabel("Bench Press", "195 lb × 8", "Rising")).toBe("Bench Press, 195 lb × 8, rising");
    expect(liftRowLabel("Cable Fly", "40 lb × 12", "Not since Aug")).toBe("Cable Fly, 40 lb × 12, not since Aug");
    expect(liftRowLabel("Dips", "10 × BW", null)).toBe("Dips, 10 × BW");
    expect(liftRowLabel("Dips", "", null)).toBe("Dips");
  });

  it("only a strength exercise with a muscle group has an area", () => {
    expect(areaOfExercise({ muscle_group: "chest", category: "strength" })).toBe("chest");
    expect(areaOfExercise({ muscle_group: "legs", category: "cardio" })).toBeNull();
    expect(areaOfExercise({ muscle_group: "", category: "strength" })).toBeNull();
    expect(areaOfExercise({ muscle_group: "neck", category: "strength" })).toBeNull();
    expect(areaOfExercise(null)).toBeNull();
  });
});

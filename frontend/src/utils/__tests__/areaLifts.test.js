import { anExercise, changePercent, chartOf, heroOf, repsCells, rowLabel, rowText, selectLift, setText } from "../areaLifts";

const set = (weight, reps, workout_day, more = {}) => ({
  weight, reps, workout_day, weight_unit: "lb", uses_body_weight: false, body_weight_used: null, body_weight_used_unit: null, ...more,
});
const counted = (then, now, change, more = {}) => ({
  exercise_id: 5, name: "Bench Press", body_weight_share: null, status: "counted", last_day: now.workout_day, best_set: now,
  sets: [then, now], best_by_reps: [], ...more,
  periods: { "3m": { then, now, change, sessions: 3, scale: more.scale || "weight",
    points: [{ day: "2026-10-08", set: 0, value: then.weight, record: false }, { day: now.workout_day, set: 1, value: now.weight, record: true }] } },
});
const bench = counted(set(175, 3, "2026-10-05"), set(187.5, 3, "2026-12-15"), 0.0714);

beforeAll(() => { jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 11, 28, 12)); });
afterAll(() => jest.useRealTimers());

test("a set reads as it was logged, in the viewer's unit", () => {
  expect(setText(bench, set(187.5, 3, "2026-12-15"), "lb")).toBe("187.5 lb × 3");
  expect(setText(bench, set(100, 5, "2026-12-15", { weight_unit: "kg" }), "kg")).toBe("100 kg × 5");
  expect(setText(bench, set(40, 20, "2026-12-15"), "lb", "reps")).toBe("20 reps at 40 lb");
  const dip = { body_weight_share: 100 };
  const weighed = { uses_body_weight: true, body_weight_used: 170, body_weight_used_unit: "lb" };
  expect(setText(dip, set(25, 8, "2026-12-15", weighed), "lb")).toBe("BW + 25 lb × 8");
  expect(setText(dip, set(0, 12, "2026-12-15", weighed), "lb", "reps")).toBe("BW × 12");
  expect(setText(dip, set(0, 12, "2026-12-15"), "lb", "reps")).toBe("BW × 12");
  expect(setText(bench, set(0, 12, "2026-12-15"), "lb")).toBe("12 reps");
});

test("hero: up, down, same, new, older", () => {
  expect(heroOf(bench, "3m", "lb")).toEqual({ best: "187.5 lb × 3", line: "up from 175 lb × 3 since Oct 5", up: true });
  const drop = counted(set(200, 3, "2026-10-05"), set(190, 3, "2026-12-15"), -0.05);
  expect(heroOf(drop, "3m", "lb")).toEqual({ best: "190 lb × 3", line: "down from 200 lb × 3 since Oct 5", up: false });
  expect(changePercent(drop, "3m", "lb")).toBe("−5%");
  const same = counted(set(200, 3, "2026-10-05"), set(200, 3, "2026-12-15"), 0);
  expect(heroOf(same, "3m", "lb").line).toBe("same as Oct 5");
  expect(changePercent(same, "3m", "lb")).toBe("0%");
  const fresh = { ...bench, status: "new", periods: null };
  expect(heroOf(fresh, "3m", "lb")).toEqual({ best: "187.5 lb × 3", line: "New lift, last done Dec 15", up: false });
  expect(changePercent(fresh, "3m", "lb")).toBe("new");
  expect(heroOf({ ...fresh, status: "older" }, "3m", "lb").line).toBe("Last done Dec 15");
});

test("rows say what changed once", () => {
  expect(rowText(bench, "3m", "lb")).toBe("175 → 187.5 lb × 3");
  expect(rowText(counted(set(170, 5, "2026-10-05"), set(187.5, 3, "2026-12-15"), 0.03), "3m", "lb")).toBe("170 lb × 5 → 187.5 lb × 3");
  expect(rowText(counted(set(40, 16, "2026-10-05"), set(40, 20, "2026-12-15"), 0.25, { scale: "reps" }), "3m", "lb")).toBe("40 lb × 16 → 20");
  expect(rowLabel(bench, "Bench Press", "3m", "lb")).toBe("Bench Press, 187.5 lb × 3, up from 175 lb × 3 since Oct 5, +7%");
});

test("the chart holds the real set and its own day, never the estimate", () => {
  const lift = { ...bench, periods: { "3m": { ...bench.periods["3m"], points: [{ day: "2026-10-08", set: 0, value: 181.3, record: false }, bench.periods["3m"].points[1]] } } };
  const chart = chartOf(lift, "3m", "lb");
  expect(chart.data[0]).toEqual({ x: "2026-10-08", day: "2026-10-05", value: 181.3, spoken: "175 lb × 3", record: false });
  expect(chart.summary).toBe("Bench Press, last 3 months: from 175 lb × 3 on Oct 5 to 187.5 lb × 3 on Dec 15, 1 new record");
  expect(chartOf(bench, "3m", "kg").data[1].value).toBeCloseTo(85.05, 1);
  expect(chartOf({ ...bench, periods: null }, "3m", "lb")).toBeNull();
});

test("best weight by reps", () => {
  const lift = { ...bench, best_by_reps: [{ reps: "1-3", set: bench.best_set, record: true }, { reps: "13+", set: null, record: false }] };
  expect(repsCells(lift, "lb")).toEqual([
    { reps: "1–3", text: "187.5", record: true, label: "1 to 3 reps: 187.5 lb × 3, new record in the last 30 days" },
    { reps: "13+", text: "–", record: false, label: "13 or more reps: none" },
  ]);
});

test("the selected lift, else the main lift of the period", () => {
  const strength = { main_lift: { "3m": 5, "6m": 6 }, lifts: [{ exercise_id: 6 }, { exercise_id: 5 }] };
  expect(selectLift(strength, "3m", null).exercise_id).toBe(5);
  expect(selectLift(strength, "3m", 6).exercise_id).toBe(6);
  expect(selectLift(strength, "3m", 99).exercise_id).toBe(5);
  expect(selectLift({ main_lift: {}, lifts: [] }, "3m", null)).toBeNull();
});

describe("words of two sets that differ", () => {
  const THEN = "2026-10-05", NOW = "2026-12-15";
  const words = (lift) => [heroOf(lift, "3m", "lb").line, rowText(lift, "3m", "lb"), changePercent(lift, "3m", "lb")];

  test("same weight, other reps: by reps, also when the change is 0 (reps count up to 30)", () => {
    expect(words(counted(set(0, 35, THEN), set(0, 45, NOW), 0, { scale: "reps" }))).toEqual(["up from 35 reps since Oct 5", "35 → 45 reps", ""]);
    expect(words(counted(set(0, 45, THEN), set(0, 35, NOW), 0, { scale: "reps" }))).toEqual(["down from 45 reps since Oct 5", "45 → 35 reps", ""]);
  });

  test("same reps, other weight: by weight", () => {
    expect(words(counted(set(40, 12, THEN), set(45, 12, NOW), 0))).toEqual(["up from 40 lb × 12 since Oct 5", "40 → 45 lb × 12", ""]);
    expect(rowText(counted(set(40, 12, THEN), set(0, 12, NOW), -1), "3m", "lb")).toBe("40 lb × 12 → 12 reps");
  });

  test("both differ: by the change, neutral when it is 0", () => {
    expect(words(counted(set(70, 15, THEN), set(90, 5, NOW), 0))).toEqual(["was 70 lb × 15 on Oct 5", "70 lb × 15 → 90 lb × 5", ""]);
    expect(words(counted(set(70, 15, THEN), set(95, 5, NOW), 0.0556))[0]).toBe("up from 70 lb × 15 since Oct 5");
  });

  test("bodyweight: another body weight is said", () => {
    const dip = (reps, day, body) => set(55, reps, day, { uses_body_weight: true, body_weight_used: body, body_weight_used_unit: "lb" });
    const lift = (then, now, change, from, to) => {
      const l = counted(then, now, change, { scale: "load", body_weight_share: 100 });
      l.periods["3m"].points.forEach((p, i) => { p.value = [from, to][i]; });
      return l;
    };
    expect(words(lift(dip(8, THEN, 170), dip(8, NOW, 180), 0.0444, 225, 235))).toEqual(["same set as Oct 5, body weight up", "BW + 55 lb × 8", "+4%"]);
    expect(words(lift(dip(8, THEN, 180), dip(8, NOW, 170), -0.0426, 235, 225))).toEqual(["same set as Oct 5, body weight down", "BW + 55 lb × 8", "−4%"]);
    // one more rep, but the line falls with the body weight
    expect(words(lift(dip(8, THEN, 200), dip(9, NOW, 170), -0.09, 247, 225))).toEqual(["was BW + 55 lb × 8 on Oct 5, body weight down", "BW + 55 lb × 8 → 9", "−9%"]);
  });

  test("sets that read the same in this unit are the same, and the line is flat", () => {
    const lift = counted(set(55.1, 8, THEN), set(25, 8, NOW, { weight_unit: "kg" }), 0.0003);
    lift.periods["3m"].points[1].value = 55.1156;
    expect(words(lift)).toEqual(["same as Oct 5", "55.1 lb × 8", "0%"]);
    const { data } = chartOf(lift, "3m", "lb");
    expect(data[0].value).toBe(data[1].value);
  });
});

test("the axis says when heights are estimates", () => {
  const caption = (then, now, scale, unit = "lb") => chartOf(counted(then, now, 0.1, { scale }), "3m", unit).unit;
  expect(caption(set(100, 8, "2026-10-05"), set(110, 8, "2026-12-15"))).toBe("lb");
  expect(caption(set(100, 5, "2026-10-05"), set(110, 8, "2026-12-15"))).toBe("lb, as sets of 8");
  expect(caption(set(100, 5, "2026-10-05"), set(110, 8, "2026-12-15"), "weight", "kg")).toBe("kg, as sets of 8");
  expect(caption(set(10, 5, "2026-10-05"), set(20, 8, "2026-12-15"), "load")).toBe("lb with body weight, as sets of 8");
  expect(caption(set(0, 5, "2026-10-05"), set(0, 8, "2026-12-15"), "reps")).toBe("reps");
});

test("no best weight by reps for a lift without any weight", () => {
  const best_by_reps = [{ reps: "1-3", set: null, record: false }, { reps: "13+", set: set(0, 20, "2026-12-15"), record: false }];
  expect(repsCells({ ...bench, best_by_reps }, "lb")).toEqual([]);
  expect(repsCells({ ...bench, body_weight_share: 100, best_by_reps }, "lb")).toHaveLength(2);
});

test("line and words never contradict (random answers)", () => {
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const pick = (list) => list[Math.floor(random() * list.length)];
  const lb = (weight, unit) => (unit === "kg" ? weight / 0.45359237 : weight);
  const factor = (reps) => (reps === 1 ? 1 : 1 + Math.min(reps, 30) / 30);
  const kinds = {};
  for (let i = 0; i < 6000; i += 1) {
    const scale = pick(["weight", "reps", "load"]);
    const one = (day) => set(scale === "reps" ? 0 : pick([20, 25, 55.1, 70, 90]), pick([1, 3, 5, 8, 15, 35, 45]), day, {
      weight_unit: pick(["lb", "kg"]),
      ...(scale === "load" && { uses_body_weight: true, body_weight_used: pick([80, 80.1, 90, 176.4, 200]), body_weight_used_unit: pick(["lb", "kg"]) }),
    });
    const then = one("2026-10-05"), now = one("2026-12-15");
    const level = (s) => (scale === "reps" ? Math.min(s.reps, 30)
      : (lb(s.weight, s.weight_unit) + (scale === "load" ? lb(s.body_weight_used, s.body_weight_used_unit) : 0)) * factor(s.reps));
    const change = Math.round((level(now) / level(then) - 1) * 10000) / 10000;
    const lift = counted(then, now, change, { scale, body_weight_share: scale === "load" ? 100 : null });
    lift.periods["3m"].points.forEach((p, n) => { const s = [then, now][n]; p.value = scale === "reps" ? s.reps : level(s) / factor(now.reps); });
    for (const unit of ["lb", "kg"]) {
      const { line } = heroOf(lift, "3m", unit);
      const percent = changePercent(lift, "3m", unit);
      const { data } = chartOf(lift, "3m", unit);
      const rise = data[1].value - data[0].value;
      const kind = /^same as/.test(line) ? "same" : /^same set/.test(line) ? "body" : line.split(" ")[0];
      kinds[kind] = (kinds[kind] || 0) + 1;
      const down = kind === "down" || /^same set.*down$/.test(line);
      const about = JSON.stringify({ then, now, change, unit, line, percent, rise });
      const differ = data[0].spoken !== data[1].spoken;
      const ok = {
        same: !differ && rise === 0 && percent === "0%",
        body: !differ && (down ? rise <= 0 && percent[0] !== "+" : rise >= 0 && percent[0] !== "−"),
        up: differ && rise >= 0 && percent[0] !== "−",
        down: differ && rise <= 0 && percent[0] !== "+",
        was: differ && (Math.abs(change) < 0.001 || /body weight/.test(line)),
      }[kind];
      if (!ok) throw new Error(about);
      expect(rowText(lift, "3m", unit).includes("→")).toBe(differ);
    }
  }
  expect(Object.keys(kinds).sort()).toEqual(["body", "down", "same", "up", "was"]);
});

test.each([
  ["chest", "a chest exercise"], ["back", "a back exercise"], ["shoulders", "a shoulder exercise"],
  ["arms", "an arm exercise"], ["legs", "a leg exercise"], ["core", "a core exercise"],
])("one exercise for %s in words", (group, words) => {
  expect(anExercise(group)).toBe(words);
});

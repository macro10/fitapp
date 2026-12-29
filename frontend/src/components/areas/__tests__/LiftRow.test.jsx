import { render } from "@testing-library/react";
import { LiftRow } from "../LiftRow";

test("the small line has the big chart's heights: the same set in lb and in kg is flat", () => {
  const set = (weight, weight_unit, workout_day) => ({ weight, weight_unit, workout_day, reps: 8, uses_body_weight: false, body_weight_used: null, body_weight_used_unit: null });
  const then = set(55.1, "lb", "2026-10-05");
  const now = set(25, "kg", "2026-12-15");
  const lift = {
    exercise_id: 5, name: "Curl", body_weight_share: null, status: "counted", last_day: now.workout_day, best_set: now, sets: [then, now], best_by_reps: [],
    periods: { "3m": { then, now, change: 0.0003, sessions: 3, scale: "weight", points: [
      { day: "2026-10-08", set: 0, value: 55.1, record: false }, { day: "2026-12-15", set: 1, value: 55.1156, record: false }] } },
  };
  const { container } = render(<ul><LiftRow lift={lift} name="Curl" period="3m" selected={false} onSelect={() => {}} /></ul>);
  const heights = container.querySelector("polyline").getAttribute("points").split(" ").map((p) => p.split(",")[1]);
  expect(heights).toHaveLength(2);
  expect(heights[0]).toBe(heights[1]);
});

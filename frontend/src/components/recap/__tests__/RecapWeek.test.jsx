import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RecapWeek from "../RecapWeek";

const none = { value: 0, usual: null };
const quiet = {
  starts_on: "2026-12-07", ends_on: "2026-12-13", finished: true, lead: { kind: "days", trained_days: 1 },
  workout_days: ["2026-12-07"], trained_days: { value: 1, usual: null }, workouts: { value: 1, usual: null },
  sets: none, volume: none, cardio_seconds: none, records: [], more_records: 0, goals_reached: [],
  habit_goal: null, streak: null, trained_groups: { main: [], secondary: [] },
};
const record = { exercise_id: 4, exercise_name: "Bench Press", kind: "heaviest", value: 225, previous_best: 215, unit: "lb", set: null, workout_id: 1, workout_day: "2026-12-07" };
const squat = { ...record, exercise_id: 5, exercise_name: "Squat", value: 300, previous_best: 280 };
const show = (over, gender = "male") =>
  render(<MemoryRouter><RecapWeek recap={{ ...quiet, ...over }} unit="lb" gender={gender} /></MemoryRouter>);

test("a quiet week shows only its lead and days", () => {
  show();
  expect(screen.getByText("1 day trained")).toBeInTheDocument();
  expect(screen.getAllByRole("listitem").map((day) => day.getAttribute("aria-label")).slice(0, 2)).toEqual(["Monday, trained", "Tuesday, rest day"]);
  expect(screen.queryByText(/records|Goals reached|Muscles|streak|usually|Sets/)).toBeNull();
  expect(screen.queryByTestId("body-map")).toBeNull();
});

test("a full week shows every part", () => {
  show({
    lead: { kind: "record", record }, records: [record, squat, ...[1, 2, 3, 4, 5].map((i) => ({ ...squat, exercise_id: 100 + i, exercise_name: `Lift ${i}` }))], sets: { value: 42, usual: 38 },
    goals_reached: [{ id: 1, exercise_id: 4, exercise_name: "Bench Press", weight: 225, weight_unit: "lb", reps: 5, is_bodyweight: false, reached_on: "2026-12-07" }],
    streak: { current: 4 }, trained_groups: { main: ["chest"], secondary: ["arms"] },
  });
  expect(screen.getByText("usually 38")).toBeInTheDocument();
  expect(screen.getByText("+10 lb")).toBeInTheDocument();
  expect(screen.queryByText("Lift 5")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Show all 6" }));
  expect(screen.getByText("Lift 5")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("225 lb × 5")).toBeInTheDocument();
  expect(screen.getByText("Trained chest, also arms")).toBeInTheDocument();
  expect(screen.getByTestId("body-map")).toBeInTheDocument();
  expect(screen.getByText("4-week streak")).toBeInTheDocument();
});

test("the record the page leads with isn't listed again", () => {
  show({ lead: { kind: "record", record }, records: [record, squat] });
  expect(screen.getAllByText("225 lb")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Bench Press, heaviest yet" })).toHaveAttribute("href", "/exercises/4");
  expect(screen.getByText("More records")).toBeInTheDocument();
  expect(screen.getByText("Squat")).toBeInTheDocument();
});

test("the only record and the only goal of a week get no list", () => {
  const { unmount } = show({ lead: { kind: "record", record }, records: [record] });
  expect(screen.queryByText("More records")).toBeNull();
  unmount();
  const goal = { id: 1, exercise_id: 4, exercise_name: "Bench Press", weight: 225, weight_unit: "lb", reps: 5, is_bodyweight: false };
  show({ lead: { kind: "goal_reached", goal }, goals_reached: [goal] });
  expect(screen.getByRole("link", { name: "Bench Press 225 lb × 5" })).toBeInTheDocument();
  expect(screen.queryByText(/goals reached/i)).toBeNull();
});

test("without a figure chosen the muscles are only said in words", () => {
  show({ trained_groups: { main: ["chest"], secondary: ["arms"] } }, null);
  expect(screen.getByText("Trained chest, also arms")).toBeInTheDocument();
  expect(screen.queryByTestId("body-map")).toBeNull();
});

test("the Crew's week is quiet, without who trained", () => {
  show({ crew: { name: "Iron Crew", trained_days: 12, target: 12, streak: 3, reached: true } });
  expect(screen.getByText("Iron Crew")).toBeInTheDocument();
  expect(screen.getByText("12 of 12 days")).toBeInTheDocument();
  expect(screen.getByText("Target met · 3-week streak")).toBeInTheDocument();
});

test("every row that opens an exercise is a LinkRow: press feedback and a chevron", () => {
  const { container } = show({ lead: { kind: "record", record }, records: [record, squat] });
  const links = [...container.querySelectorAll('a[href^="/exercises/"]')];
  expect(links.map((a) => a.textContent)).toEqual(expect.arrayContaining(["Bench Press, heaviest yet", "Squat"]));
  links.forEach((a) => {
    const surface = a.closest(".relative");
    expect(surface.className).toMatch(/surface-link:active/);
    expect(surface.querySelector('[data-chevron][aria-hidden="true"]')).toBeInTheDocument();
  });
});

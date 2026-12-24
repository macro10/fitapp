// Ticket 03 (tappable): cards that now open what they show; a friend's cards stay plain (InfoCard).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import PerformedExerciseList from "../PerformedExerciseList";
import WorkoutPrSection from "../WorkoutPrSection";
import RecapWeek from "../recap/RecapWeek";
import { StatTiles } from "../ui/stat-tiles";
import { NavigationProvider, useNav } from "../../contexts/NavigationContext";

jest.mock("../../contexts/PreferencesContext", () => ({ useWeightUnit: () => "lb" }));

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

const at = (ui) =>
  render(
    <MemoryRouter initialEntries={["/start"]}>
      <Routes>
        <Route path="/start" element={ui} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );

const bench = { id: 1, name: "Bench Press", muscle_group: "chest", category: "strength" };
const row = (id, exercise, extra = {}) => ({ id, exercise, sets: 2, reps_per_set: [5, 5], weights_per_set: [135, 135], weight_unit: "lb", ...extra });
const workout = (rows) => ({ id: 9, performed_exercises: rows });

describe("exercise cards", () => {
  test("own card: the whole card opens the exercise page", () => {
    at(<PerformedExerciseList workout={workout([row(11, bench)])} />);
    const link = screen.getByRole("link", { name: "Bench Press" });
    expect(link.closest("li")).toHaveClass("relative");
    fireEvent.click(link);
    expect(screen.getByTestId("where")).toHaveTextContent("/exercises/1");
  });

  test("superset members each open their own exercise", () => {
    const squat = { id: 2, name: "Squat", muscle_group: "legs", category: "strength" };
    at(<PerformedExerciseList workout={workout([row(11, bench, { superset_group: 1 }), row(12, squat, { superset_group: 1 })])} />);
    expect(screen.getByRole("link", { name: "Squat" })).toHaveAttribute("href", "/exercises/2");
    expect(screen.getByRole("link", { name: "Bench Press" })).toHaveAttribute("href", "/exercises/1");
  });

  test("a friend's card is not a link", () => {
    at(<PerformedExerciseList workout={workout([row(11, bench)])} social />);
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("sets line (calmer-screens 02): compact, the unit once", () => {
  const lift = (extra) => workout([{ id: 11, exercise: bench, weight_unit: "lb", ...extra }]);
  const line = (w, props) => {
    at(<PerformedExerciseList workout={w} {...props} />);
    return screen.getByTestId("sets-line").textContent;
  };
  test("equal sets fold", () => {
    expect(line(lift({ sets: 3, reps_per_set: [8, 8, 8], weights_per_set: [185, 185, 185] }))).toBe("3 × 8 @ 185 lb");
  });
  test("same weight, different reps", () => {
    expect(line(lift({ sets: 3, reps_per_set: [8, 8, 7], weights_per_set: [140, 140, 140] }))).toBe("8 · 8 · 7 @ 140 lb");
  });
  test("different weights", () => {
    expect(line(lift({ sets: 3, reps_per_set: [10, 8, 6], weights_per_set: [50, 55, 60] }))).toBe("10 × 50 · 8 × 55 · 6 × 60 lb");
  });
  test("a friend's kg row reads in the viewer's unit", () => {
    expect(line(lift({ sets: 2, reps_per_set: [5, 3], weights_per_set: [60, 100], weight_unit: "kg" }), { social: true })).toBe("5 × 132.3 · 3 × 220.5 lb");
  });
  test("own row in the other unit keeps both units", () => {
    expect(line(lift({ sets: 2, reps_per_set: [5, 3], weights_per_set: [60, 60], weight_unit: "kg" }))).toBe("5 · 3 @ 60 kg (132.3 lb)");
    cleanup();
    expect(line(lift({ sets: 2, reps_per_set: [5, 3], weights_per_set: [60, 100], weight_unit: "kg" }))).toBe("1 × 5 @ 60 kg (132.3 lb) · 1 × 3 @ 100 kg (220.5 lb)");
  });
});

describe("PR cards", () => {
  const prs = [{ exercise_id: 1, kind: "heaviest", value: 225, previous_best: 215, unit: "lb", workout_id: 9 }];
  test("own PR card opens the exercise page", () => {
    at(<WorkoutPrSection prs={prs} nameOf={() => "Bench Press"} linked />);
    fireEvent.click(screen.getByRole("link", { name: "Bench Press" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/exercises/1");
  });

  test("without linked it stays plain", () => {
    at(<WorkoutPrSection prs={prs} nameOf={() => "Bench Press"} />);
    expect(screen.getByText("Bench Press")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("recap week crew card", () => {
  const none = { value: 0, usual: null };
  const recap = {
    starts_on: "2026-12-07", ends_on: "2026-12-13", finished: true, lead: { kind: "days", trained_days: 1 },
    workout_days: ["2026-12-07"], trained_days: { value: 1, usual: null }, workouts: { value: 1, usual: null },
    sets: none, volume: none, cardio_seconds: none, records: [], more_records: 0, goals_reached: [],
    habit_goal: null, streak: null, trained_groups: { main: [], secondary: [] },
    crew: { name: "Iron Crew", trained_days: 3, target: 4, streak: 2, reached: false },
  };
  test("opens the Crew page", () => {
    at(<RecapWeek recap={recap} unit="lb" gender="male" />);
    fireEvent.click(screen.getByRole("link", { name: "Iron Crew" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/friends/crew");
  });
});

describe("plain cards are Info Cards (tappable 03)", () => {
  const infoCardOf = (li) => {
    expect(li).not.toHaveClass("border");
    expect(li.firstElementChild).toHaveClass("rounded-xl", "border", "bg-card", "text-card-foreground");
  };
  test("a friend's exercise card", () => {
    at(<PerformedExerciseList workout={workout([row(1, bench)])} exerciseMap={{ 1: bench }} social />);
    infoCardOf(screen.getByText("Bench Press").closest("li"));
  });
  test("an unlinked PR card", () => {
    at(<WorkoutPrSection prs={[{ exercise_id: 1, kind: "heaviest", value: 140, previous_best: 135, unit: "lb", workout_id: 9 }]} nameOf={() => "Bench Press"} />);
    infoCardOf(screen.getByTestId("pr-row"));
  });
  test("stat tiles", () => {
    at(<StatTiles items={[{ label: "Sets", value: 3 }, { label: "Exercises", value: 2 }]} />);
    screen.getAllByRole("listitem").forEach(infoCardOf);
  });
});

describe("link titles wrap (tappable 03)", () => {
  test("a long exercise name is fully readable", () => {
    const long = { ...bench, name: "Single Arm Landmine Rotational Press With Pause" };
    at(<PerformedExerciseList workout={workout([row(1, long)])} exerciseMap={{ 1: long }} />);
    const link = screen.getByRole("link", { name: long.name });
    expect(link).not.toHaveClass("truncate");
    expect(link).toHaveClass("break-words");
  });
});

describe("recap crew card is a Link Card (tappable 03)", () => {
  test("whole card, h2 title", () => {
    const recap = {
      starts_on: "2026-12-07", ends_on: "2026-12-13", finished: true, lead: { kind: "days", trained_days: 1 },
      workout_days: ["2026-12-07"], trained_days: { value: 1, usual: null }, workouts: { value: 1, usual: null },
      sets: { value: 0, usual: null }, volume: { value: 0, usual: null }, cardio_seconds: { value: 0, usual: null }, records: [], more_records: 0, goals_reached: [],
      habit_goal: null, streak: null, trained_groups: { main: [], secondary: [] },
      crew: { name: "Iron Crew", trained_days: 3, target: 4, streak: 2, reached: false },
    };
    at(<RecapWeek recap={recap} unit="lb" gender="male" />);
    const link = screen.getByRole("link", { name: "Iron Crew" });
    expect(link.closest("h2")).not.toBeNull();
    expect(link.closest(".shadow-card")).not.toBeNull();
  });
});

describe("back steps (tappable 03)", () => {
  function Back() {
    const { back } = useNav();
    return <button type="button" onClick={() => back({ slide: false })}>exercise page back</button>;
  }
  test("workout -> exercise card -> back shows the workout again", async () => {
    render(
      <MemoryRouter initialEntries={["/workouts/9"]}><NavigationProvider seed={false}>
        <Routes>
          <Route path="/workouts/9" element={<PerformedExerciseList workout={workout([row(1, bench)])} exerciseMap={{ 1: bench }} />} />
          <Route path="/exercises/:id" element={<Back />} />
        </Routes>
      </NavigationProvider></MemoryRouter>
    );
    fireEvent.click(screen.getByRole("link", { name: "Bench Press" }));
    fireEvent.click(await screen.findByRole("button", { name: "exercise page back" }));
    expect(await screen.findByRole("link", { name: "Bench Press" })).toHaveAttribute("href", "/exercises/1");
  });
});

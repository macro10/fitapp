import { render, screen, within } from "@testing-library/react";
import { WeekDaysNext, WeekDayLetters, dayState } from "../week-days-next";

const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const week = (marks) => [...marks].map((m, i) => ({
  name: NAMES[i], letter: NAMES[i][0], active: m === "d" || m === "T", isToday: m === "t" || m === "T",
  isFuture: m === "f", onBreak: m === "b", missed: m === "m",
}));

test.each(["a", "b"])("look %s: every day says its state in words", (look) => {
  render(<WeekDaysNext look={look} label="This week" days={week("drmtfbf")} />);
  const days = within(screen.getByRole("list", { name: "This week" })).getAllByRole("listitem");
  expect(days.map((d) => d.getAttribute("aria-label"))).toEqual([
    "Monday, trained", "Tuesday, rest day", "Wednesday, no workout", "Thursday, today",
    "Friday, upcoming", "Saturday, on a break", "Sunday, upcoming",
  ]);
});

test("today done reads trained; sm hides letters, WeekDayLetters is for the eye only", () => {
  const { container } = render(<><WeekDayLetters days={week("rrrtfff")} /><WeekDaysNext size="sm" label="Ging" days={week("ddrTfff")} /></>);
  expect(screen.getByRole("listitem", { name: "Thursday, today, trained" })).toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Ging" })).queryByText("M")).toBeNull();
  expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent("MTWTFSS");
  expect(dayState({ active: false, onBreak: true, isToday: true })).toBe("break");
});

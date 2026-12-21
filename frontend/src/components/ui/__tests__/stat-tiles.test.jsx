import { render, screen, within } from "@testing-library/react";
import { StatTiles, workoutStatItems } from "../stat-tiles";

test("workout stats: Volume, Exercises, Sets as a named list", () => {
  render(<StatTiles label="Workout stats" items={workoutStatItems({ volume: 12450, exerciseCount: 5, setCount: 17 }, "lb")} />);
  const list = screen.getByRole("list", { name: "Workout stats" });
  const items = within(list).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual([expect.stringMatching(/12,450\slb\s*Volume/), "5Exercises", "17Sets"]);
});

test("kg converts the lb volume; duration adds a fourth tile", () => {
  const items = workoutStatItems({ volume: 2204.6, exerciseCount: 2, setCount: 6, durationSec: 1500 }, "kg");
  expect(items.map((i) => i.label)).toEqual(["Volume", "Exercises", "Sets", "Duration"]);
  expect(items[0].value).toMatch(/1,000 kg/);
  expect(items[3].value).toBe("25 min");
});

test("cardio only drops Volume; no items renders nothing", () => {
  expect(workoutStatItems({ exerciseCount: 1, setCount: 0, durationSec: 30 }, "lb", { showVolume: false }).map((i) => i.label))
    .toEqual(["Exercises", "Sets", "Duration"]);
  const { container } = render(<StatTiles items={[]} />);
  expect(container).toBeEmptyDOMElement();
});

test("long values keep number and unit together and step the font down", () => {
  render(<StatTiles label="All-time stats" items={workoutStatItems({ volume: 1284300, exerciseCount: 112, setCount: 1938 }, "lb")} />);
  const value = screen.getByText("1,284,300 lb");
  expect(value.textContent).toBe("1,284,300\u00A0lb");
  expect(value).toHaveClass("whitespace-nowrap", "text-base");
  expect(screen.getByText("112")).not.toHaveClass("text-base");
});

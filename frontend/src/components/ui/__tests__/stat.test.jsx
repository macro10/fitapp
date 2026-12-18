import { render, screen } from "@testing-library/react";
import { Stat } from "../stat";

test("puts the big number first and the small label under it", () => {
  const { container } = render(<Stat value="225 lb" label="Est. 1RM" />);
  const texts = [...container.querySelectorAll("p")].map((p) => p.textContent);
  expect(texts).toEqual(["225 lb", "Est. 1RM"]);
  expect(screen.getByText("225 lb")).toHaveClass("font-bold", "tabular-nums");
});

test("shows an optional note under the label", () => {
  const { container } = render(<Stat value="12" label="Sets" note="usually 18" />);
  expect([...container.querySelectorAll("p")].map((p) => p.textContent)).toEqual(["12", "Sets", "usually 18"]);
});

test("large size makes the number bigger", () => {
  render(<Stat value="9" label="Reps" size="lg" />);
  expect(screen.getByText("9")).toHaveClass("text-3xl");
});

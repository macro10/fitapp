import { render, screen } from "@testing-library/react";
import { PrRow, prRowProps } from "../pr-row";

test("builds texts from a PR in the viewer's unit", () => {
  expect(prRowProps({ kind: "heaviest", value: 225, previous_best: 215, unit: "lb" }, "lb"))
    .toEqual({ label: "Heaviest", value: "225 lb", prev: "215 lb" });
  expect(prRowProps({ kind: "reps", value: 15, previous_best: null, unit: "reps" })).toEqual({ label: "Most reps", value: "15 reps", prev: null });
  expect(prRowProps({ kind: "e1rm", value: null, previous_best: null, unit: "lb" }).value).toBeNull();
  expect(prRowProps({ kind: "heaviest", value: 220.46, previous_best: null, unit: "lb" }, "kg").value).toBe("100 kg");
});

test("reads label, value and previous best; the trophy is optional", () => {
  const { container, rerender } = render(<PrRow mark label="Heaviest" sub="Bench Press" value="225 lb" prev="215 lb" />);
  expect(container).toHaveTextContent("HeaviestBench Press225 lb · prev, previous best 215 lb");
  expect(screen.getByText("225 lb")).toBeInTheDocument();
  const withMark = container.querySelectorAll("svg").length;
  rerender(<PrRow label="Heaviest" value="225 lb" />);
  expect(container.querySelectorAll("svg").length).toBeLessThan(withMark || 1);
  expect(container).not.toHaveTextContent("prev");
});

test("the previous best can wrap under the value: a plain space sits between the two unbroken parts", () => {
  render(<PrRow label="Heaviest" value="225 lb" prev="215 lb" />);
  const value = screen.getByText("225 lb");
  expect(value).toHaveClass("whitespace-nowrap");
  expect(value.parentElement).toHaveClass("min-w-0");
  expect([...value.parentElement.childNodes].some((n) => n.nodeType === 3 && n.textContent === " ")).toBe(true);
});

test("wrap: same words, but the sub line and the previous best may move to their own lines", () => {
  const { container } = render(<PrRow wrap mark label="Heaviest" sub="Dec 26, 2025" value="225 lb" prev="215 lb" />);
  expect(container).toHaveTextContent("HeaviestDec 26, 2025225 lb · prev, previous best 215 lb");
  expect(screen.getByText("215 lb")).toHaveClass("whitespace-nowrap");
  expect(screen.getByText("215 lb").parentElement).not.toHaveClass("whitespace-nowrap");
  expect(container.querySelector("wbr")).toBeInTheDocument();
});

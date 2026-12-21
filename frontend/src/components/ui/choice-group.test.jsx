import { render, screen, fireEvent } from "@testing-library/react";
import { ChoiceGroup } from "./choice-group";

const OPTIONS = [{ value: 3, label: "3", ariaLabel: "3 days" }, { value: 4, label: "4", ariaLabel: "4 days" }, { value: 5, label: "5" }];

test("radios with arrow keys that move and choose", () => {
  const onChange = jest.fn();
  render(<ChoiceGroup label="Days" options={OPTIONS} value={4} onChange={onChange} />);
  const group = screen.getByRole("radiogroup", { name: "Days" });
  expect(group).toBeInTheDocument();
  const four = screen.getByRole("radio", { name: "4 days" });
  expect(four).toHaveAttribute("aria-checked", "true");
  expect(four).toHaveAttribute("tabindex", "0");
  fireEvent.keyDown(four, { key: "ArrowRight" });
  expect(onChange).toHaveBeenLastCalledWith(5);
  expect(screen.getByRole("radio", { name: "5" })).toHaveFocus();
  fireEvent.keyDown(four, { key: "Home" });
  expect(onChange).toHaveBeenLastCalledWith(3);
});

test("option ariaLabel names the radio", () => {
  render(<ChoiceGroup label="Days" options={OPTIONS} value={3} onChange={() => {}} />);
  expect(screen.getByRole("radio", { name: "3 days" })).toBeInTheDocument();
  expect(screen.queryByRole("radio", { name: "3" })).not.toBeInTheDocument();
});

test("disabled: no choosing by click or key", () => {
  const onChange = jest.fn();
  render(<ChoiceGroup label="Days" options={OPTIONS} value={3} onChange={onChange} disabled />);
  const radios = screen.getAllByRole("radio");
  radios.forEach((r) => expect(r).toBeDisabled());
  fireEvent.click(radios[1]);
  fireEvent.keyDown(radios[0], { key: "ArrowRight" });
  expect(onChange).not.toHaveBeenCalled();
});

test("labelId uses a label outside instead of its own", () => {
  render(<><span id="outside">Weight unit</span><ChoiceGroup labelId="outside" options={OPTIONS} value={3} onChange={() => {}} /></>);
  expect(screen.getByRole("radiogroup", { name: "Weight unit" })).toBeInTheDocument();
  expect(screen.getAllByText("Weight unit")).toHaveLength(1);
});

test("groupClassName and groupRef reach the radiogroup", () => {
  const ref = { current: null };
  render(<ChoiceGroup label="Days" options={OPTIONS} value={3} onChange={() => {}} variant="chips" groupClassName="flex-nowrap overflow-x-auto" groupRef={ref} />);
  const group = screen.getByRole("radiogroup");
  expect(group).toHaveClass("flex-nowrap", "overflow-x-auto", "flex");
  expect(group).not.toHaveClass("flex-wrap");
  expect(ref.current).toBe(group);
});

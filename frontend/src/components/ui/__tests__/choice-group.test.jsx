import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChoiceGroup } from "../choice-group";

function Unit({ variant }) {
  const [v, setV] = useState("lb");
  return <ChoiceGroup label="Weight unit" variant={variant} value={v} onChange={setV}
    options={[{ value: "lb", label: "lb" }, { value: "kg", label: "kg" }, { value: "st", label: "st", description: "stone" }]} />;
}

test.each(["segmented", "chips"])("%s: a named radio group, click and arrow keys choose", (variant) => {
  render(<Unit variant={variant} />);
  screen.getByRole("radiogroup", { name: "Weight unit" });
  const lb = screen.getByRole("radio", { name: "lb" });
  expect(lb).toBeChecked();
  expect(lb).toHaveAttribute("tabindex", "0");
  expect(screen.getByRole("radio", { name: "kg" })).toHaveAttribute("tabindex", "-1");
  fireEvent.click(screen.getByRole("radio", { name: "kg" }));
  expect(screen.getByRole("radio", { name: "kg" })).toBeChecked();
  fireEvent.keyDown(screen.getByRole("radio", { name: "kg" }), { key: "ArrowRight" });
  expect(screen.getByRole("radio", { name: "st stone" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "st stone" })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("radio", { name: "st stone" }), { key: "ArrowRight" });
  expect(lb).toBeChecked();
  fireEvent.keyDown(lb, { key: "End" });
  expect(screen.getByRole("radio", { name: "st stone" })).toBeChecked();
});

test("hidden label still names the group", () => {
  render(<ChoiceGroup label="Muscle group" labelHidden variant="chips" value="all" onChange={() => {}} options={[{ value: "all", label: "All" }]} />);
  expect(screen.getByRole("radiogroup", { name: "Muscle group" })).toBeInTheDocument();
});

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

test("tone neutral: the choice is a gray pill, not green", () => {
  render(<ChoiceGroup label="Days" options={OPTIONS} value={3} onChange={() => {}} tone="neutral" />);
  expect(screen.getByRole("radio", { checked: true })).toHaveClass("bg-muted", "text-foreground", "min-h-[44px]");
  expect(screen.getByRole("radio", { checked: true })).not.toHaveClass("bg-primary");
  expect(screen.getByRole("radiogroup")).toHaveClass("bg-card");
});

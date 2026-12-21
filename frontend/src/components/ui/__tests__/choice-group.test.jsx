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

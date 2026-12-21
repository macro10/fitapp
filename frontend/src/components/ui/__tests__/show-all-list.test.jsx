import { fireEvent, render, screen } from "@testing-library/react";
import { ShowAllList } from "../show-all-list";

const items = Array.from({ length: 8 }, (_, i) => ({ id: i, name: `Item ${i}` }));
const renderIt = (props = {}) =>
  render(<ShowAllList name="t" items={items} limit={5} getKey={(it) => it.id} renderItem={(it) => it.name} {...props} />);

test("shows the first N items and a Show all button", () => {
  renderIt();
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(screen.getByRole("button", { name: "Show all 8" })).toHaveAttribute("aria-expanded", "false");
});

test("Show all reveals the rest and keeps focus on the button", () => {
  renderIt();
  const button = screen.getByRole("button", { name: "Show all 8" });
  button.focus();
  fireEvent.click(button);
  expect(screen.getAllByRole("listitem")).toHaveLength(8);
  const fewer = screen.getByRole("button", { name: "Show fewer" });
  expect(fewer).toBe(button);
  expect(fewer).toHaveFocus();
  expect(fewer).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(fewer);
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  expect(screen.getByRole("button", { name: "Show all 8" })).toHaveFocus();
});

test("no button when everything fits", () => {
  render(<ShowAllList name="t" items={items.slice(0, 3)} limit={5} getKey={(it) => it.id} renderItem={(it) => it.name} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByRole("button")).toBeNull();
});

test("button is a 44px touch target and the list takes a label", () => {
  renderIt({ "aria-label": "Records" });
  expect(screen.getByRole("list", { name: "Records" })).toBeInTheDocument();
  expect(screen.getByRole("button")).toHaveClass("min-h-[44px]");
});

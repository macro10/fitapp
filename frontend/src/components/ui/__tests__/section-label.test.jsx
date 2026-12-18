import { render, screen } from "@testing-library/react";
import { SectionLabel } from "../section-label";

test("renders a level-2 heading in the section label style", () => {
  render(<SectionLabel>Recent sessions</SectionLabel>);
  const h = screen.getByRole("heading", { level: 2, name: "Recent sessions" });
  expect(h).toHaveClass("uppercase", "text-muted-foreground");
});

test("can render as another element and keeps extra classes", () => {
  render(<SectionLabel as="h3" className="mt-4">Records</SectionLabel>);
  expect(screen.getByRole("heading", { level: 3, name: "Records" })).toHaveClass("mt-4");
});

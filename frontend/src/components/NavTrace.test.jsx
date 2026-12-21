import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NavigationProvider, useNav } from "../contexts/NavigationContext";
import { VersionLine } from "./NavTrace";
import { navTraceText, resetNavTraceForTests, setNavTrace } from "../utils/navTrace";
import { Sheet, SheetContent } from "./ui/sheet";

beforeEach(() => {
  localStorage.clear();
  resetNavTraceForTests();
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } });
});
afterEach(() => {
  localStorage.clear();
  resetNavTraceForTests();
});

function Moves() {
  const { go, back } = useNav();
  return (
    <>
      <button onClick={() => go("/friends?tab=x")}>to friends</button>
      <button onClick={() => back({ slide: false })}>go back</button>
    </>
  );
}

test("no Copy trace row until 7 taps on the version line; the row copies the moves as plain text", async () => {
  render(
    <MemoryRouter>
      <NavigationProvider seed={false}>
        <Moves />
        <VersionLine />
      </NavigationProvider>
    </MemoryRouter>
  );
  expect(screen.queryByRole("button", { name: "Copy trace" })).toBeNull();
  const version = screen.getByRole("button", { name: /^Version / });
  for (let i = 0; i < 7; i += 1) fireEvent.click(version);
  expect(screen.getByText("Trace on · 0 events")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "to friends" }));
  fireEvent.click(screen.getByRole("button", { name: "go back" }));
  await act(async () => {});
  expect(screen.getByText("Trace on · 4 events")).toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy trace" })));
  const text = navigator.clipboard.writeText.mock.calls[0][0];
  expect(text.split("\n").slice(1).map((l) => l.split(" ").slice(1, 3).join(" "))).toEqual(["push /friends", "scroll-restore(0) /friends", "pop /", "scroll-restore(0) /"]); // the move, then its scroll-restore
  expect(screen.getByRole("button", { name: "Copy trace, Copied" })).toBeInTheDocument();
  for (let i = 0; i < 7; i += 1) fireEvent.click(version);
  expect(screen.queryByRole("button", { name: /Copy trace/ })).toBeNull();
  expect(screen.queryByText(/Trace on/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Copy trace" })).toBeNull();
});

function SheetToggle() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open sheet</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="Test sheet">
          <button onClick={() => setOpen(false)}>close sheet</button>
        </SheetContent>
      </Sheet>
    </>
  );
}

test("a real Sheet logs overlay-open and overlay-close, once each, with the screen's path", () => {
  setNavTrace(true);
  render(
    <MemoryRouter initialEntries={["/body-weight"]}>
      <SheetToggle />
    </MemoryRouter>
  );
  expect(navTraceText()).not.toMatch(/overlay/); // closed on mount: nothing
  fireEvent.click(screen.getByRole("button", { name: "open sheet" }));
  fireEvent.click(screen.getByRole("button", { name: "close sheet" }));
  const got = navTraceText().split("\n").slice(1).map((l) => l.split(" ").slice(1, 3).join(" "));
  expect(got).toEqual(["overlay-open(Sheet) /body-weight", "overlay-close(Sheet) /body-weight"]);
});

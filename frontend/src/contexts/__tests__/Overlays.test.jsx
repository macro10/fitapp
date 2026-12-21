// Overlays are not back steps (ADR 0009): opening one adds no history entry, back leaves the screen.
import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { LayerProvider } from "../LayerContext";
import { NavigationProvider, useSheetState } from "../NavigationContext";
import { useFormMemory } from "../../hooks/useFormMemory";
import { ConfirmSheet, Sheet, SheetContent, SheetTitle } from "../../components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from "../../components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";

function Note() {
  const [values, change] = useFormMemory("overlays-test-note", { note: "" });
  return <input aria-label="Note" value={values.note} onChange={(e) => change({ note: e.target.value })} />;
}

function Page() {
  const [profile, setProfile] = useSheetState("profile");
  const [kind, setKind] = useState(null);
  const is = (name) => kind === name;
  const set = (name) => (next) => setKind(next ? name : null);
  return (
    <div>
      <h1>Page</h1>
      <button onClick={() => setProfile(true)}>open profile</button>
      {["dialog", "alert", "confirm", "popover", "select"].map((name) => (
        <button key={name} onClick={() => setKind(name)}>open {name}</button>
      ))}
      <Sheet open={profile} onOpenChange={setProfile}>
        <SheetContent>
          <SheetTitle>Profile</SheetTitle>
          <Link to="/body-weight">Body weight</Link>
          <Note />
          <button onClick={() => setProfile(false)}>close profile</button>
        </SheetContent>
      </Sheet>
      <Dialog open={is("dialog")} onOpenChange={set("dialog")}>
        <DialogContent><DialogTitle>The dialog</DialogTitle></DialogContent>
      </Dialog>
      <AlertDialog open={is("alert")} onOpenChange={set("alert")}>
        <AlertDialogContent><AlertDialogTitle>The alert</AlertDialogTitle></AlertDialogContent>
      </AlertDialog>
      <ConfirmSheet open={is("confirm")} onOpenChange={set("confirm")} title="The confirm" confirmLabel="Yes" onConfirm={() => {}} />
      <Popover open={is("popover")} onOpenChange={set("popover")}>
        <PopoverTrigger>trigger</PopoverTrigger>
        <PopoverContent>The popover</PopoverContent>
      </Popover>
      <Select open={is("select")} onOpenChange={set("select")} value="a">
        <SelectTrigger aria-label="Pick"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="a">Alpha</SelectItem><SelectItem value="b">The select</SelectItem></SelectContent>
      </Select>
    </div>
  );
}

const Named = ({ name }) => <h1>{name}</h1>;
const show = () => render(
  <BrowserRouter>
    <LayerProvider>
      <NavigationProvider seed={false}>
        <Routes>
          <Route path="/" element={<Named name="Start" />} />
          <Route path="/page" element={<Page />} />
          <Route path="/body-weight" element={<Named name="Body weight page" />} />
        </Routes>
      </NavigationProvider>
    </LayerProvider>
  </BrowserRouter>,
);

const settle = async () => {
  for (let i = 0; i < 3; i += 1) await act(() => new Promise((resolve) => { setTimeout(resolve, 20); }));
};
const go = async (delta) => { window.history.go(delta); await settle(); };
const tap = (name) => fireEvent.click(screen.getByText(name));
const at = (name) => screen.getByRole("heading", { level: 1, name, hidden: true });
const profile = () => screen.queryByText("Profile");

beforeAll(() => { Element.prototype.scrollIntoView ??= jest.fn(); }); // Radix Select scrolls; jsdom has none

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  window.history.pushState({ key: "page", idx: 1 }, "", "/page");
});

test.each([
  ["profile", "Profile"], ["dialog", "The dialog"], ["alert", "The alert"],
  ["confirm", "The confirm"], ["popover", "The popover"], ["select", null],
])("opening a %s adds no history entry, and back leaves the screen", async (name, text) => {
  show();
  await settle();
  const length = window.history.length;
  const { key } = window.history.state;
  tap(`open ${name}`);
  await settle();
  if (text) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  else expect(screen.getByLabelText("Pick")).toHaveAttribute("aria-expanded", "true"); // jsdom draws no list
  expect(window.history.length).toBe(length);
  expect(window.history.state.key).toBe(key); // the same entry (screen state may be written into it)
  await go(-1);
  at("Start");
  if (text) expect(screen.queryByText(text)).not.toBeInTheDocument();
});

test("back with the sheet open leaves the screen; coming back it is closed", async () => {
  show();
  tap("open profile");
  await go(-1);
  at("Start");
  await go(1);
  at("Page");
  expect(profile()).not.toBeInTheDocument();
});

test("a link inside the sheet: back reopens the sheet, a second back leaves the screen", async () => {
  show();
  tap("open profile");
  tap("Body weight");
  await settle();
  at("Body weight page");
  expect(profile()).not.toBeInTheDocument();
  await go(-1);
  at("Page");
  expect(profile()).toBeInTheDocument();
  await go(-1);
  at("Start");
  await go(1);
  at("Page");
  expect(profile()).not.toBeInTheDocument();
});

test.each(["close button", "Escape"])("closed by %s: no forward entry is left", async (how) => {
  show();
  await settle();
  const length = window.history.length;
  tap("open profile");
  if (how === "Escape") fireEvent.keyDown(screen.getByText("Profile"), { key: "Escape" });
  else tap("close profile");
  await settle();
  expect(profile()).not.toBeInTheDocument();
  expect(window.history.length).toBe(length);
  await go(1);
  at("Page");
  expect(profile()).not.toBeInTheDocument();
  await go(-1);
  at("Start");
});

test("typed values are kept after an accidental back", async () => {
  show();
  tap("open profile");
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: "sore knee" } });
  await go(-1);
  await go(1);
  tap("open profile");
  expect(screen.getByLabelText("Note")).toHaveValue("sore knee");
});

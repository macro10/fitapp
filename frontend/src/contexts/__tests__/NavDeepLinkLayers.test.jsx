import { useEffect, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { LayerProvider } from "../LayerContext";
import { NavigationProvider, useNav } from "../NavigationContext";
import { Sheet, SheetContent, SheetTitle } from "../../components/ui/sheet";

function Workout({ load }) {
  const nav = useNav();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState("loading");
  const fetchIt = () => load().then(() => setState("ok"), () => setState("error"));
  useEffect(() => { fetchIt(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <p>workout page {state}</p>
      {state === "error" && <button onClick={fetchIt}>Retry</button>}
      <button onClick={() => setOpen(true)}>More</button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent><SheetTitle>sheet open</SheetTitle></SheetContent>
      </Sheet>
      <button onClick={() => nav.back()}>Back</button>
    </div>
  );
}

const app = (load) => (
  <BrowserRouter>
    <LayerProvider>
      <NavigationProvider seed>
        <Routes>
          <Route path="/" element={<p>home page</p>} />
          <Route path="/workouts/:id" element={<Workout load={load} />} />
        </Routes>
      </NavigationProvider>
    </LayerProvider>
  </BrowserRouter>
);

describe("deep link inside the layer provider (real history)", () => {
  beforeEach(() => window.history.replaceState(null, "", "/workouts/5"));

  it("renders, opens a sheet, and back leaves for the parent", async () => {
    render(app(() => Promise.resolve()));
    expect(await screen.findByText("workout page ok")).toBeInTheDocument();
    fireEvent.click(screen.getByText("More"));
    expect(await screen.findByText("sheet open")).toBeInTheDocument();
    act(() => window.history.back());
    expect(await screen.findByText("home page")).toBeInTheDocument();
    expect(screen.queryByText("sheet open")).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("the page's Back button with a sheet open goes to the parent", async () => {
    render(app(() => Promise.resolve()));
    fireEvent.click(await screen.findByText("More"));
    expect(await screen.findByText("sheet open")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Back"));
    expect(await screen.findByText("home page")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("an API error page can Retry", async () => {
    const load = jest.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue();
    render(app(load));
    fireEvent.click(await screen.findByText("Retry"));
    expect(await screen.findByText("workout page ok")).toBeInTheDocument();
    fireEvent.click(screen.getByText("More"));
    expect(await screen.findByText("sheet open")).toBeInTheDocument();
  });
});

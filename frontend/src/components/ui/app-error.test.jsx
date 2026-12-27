import { render, screen } from "@testing-library/react";
import { AppErrorBoundary } from "./app-error";
import { configureHealthSignals } from "../../utils/healthSignals";

const Crash = () => { throw new Error("render boom"); };

let send;
let consoleError;
beforeEach(() => {
  send = jest.fn();
  configureHealthSignals({ enabled: true, send });
  window.history.replaceState(null, "", "/exercises/44");
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  consoleError.mockRestore();
  configureHealthSignals();
  window.history.replaceState(null, "", "/");
});

test("children show as usual when nothing fails", () => {
  render(<AppErrorBoundary><p>fine</p></AppErrorBoundary>);
  expect(screen.getByText("fine")).toBeInTheDocument();
  expect(send).not.toHaveBeenCalled();
});

test("a render error shows the calm screen with Reload and sends one render report", () => {
  const { container } = render(<AppErrorBoundary><Crash /></AppErrorBoundary>);
  expect(screen.getAllByRole("heading")).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1, name: "Something went wrong" })).toBeInTheDocument();
  const reload = screen.getByRole("button", { name: "Reload" });
  expect(reload.className).toMatch(/h-11/);
  expect(container.innerHTML).not.toMatch(/red|destructive|warning/);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toBe("errors/");
  expect(send.mock.calls[0][1]).toMatchObject({ kind: "render", message: "render boom", route: "/exercises/:id" });
});

test("a failing report still shows the screen", () => {
  send.mockImplementation(() => { throw new Error("blocked"); });
  render(<AppErrorBoundary><Crash /></AppErrorBoundary>);
  expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
});

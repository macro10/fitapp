import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { dismissRecap } from "../../../api";
import { toDateKey } from "../../../utils/bodyWeight";
import RecapCard from "../RecapCard";

jest.mock("../../../api", () => ({ dismissRecap: jest.fn() }));
const mockToast = jest.fn();
jest.mock("../../../hooks/use-toast", () => ({ useToast: () => ({ toast: mockToast }) }));

const card = { starts_on: "2026-12-14", finished: false, trained_days: 3, lead: { kind: "days", trained_days: 3 } };
const show = (onDismissed = jest.fn()) => {
  render(<MemoryRouter><RecapCard card={card} onDismissed={onDismissed} /></MemoryRouter>);
  return onDismissed;
};
beforeEach(() => { dismissRecap.mockReset(); mockToast.mockReset(); });

test("says the lead and opens the week's recap", () => {
  show();
  expect(screen.getByRole("link", { name: "Your week" })).toHaveAttribute("href", "/recap/2026-12-14");
  expect(screen.getByRole("heading", { level: 2, name: "Your week" })).toBeInTheDocument();
  expect(screen.getByText("3 days trained")).toBeInTheDocument();
});

test("Not now puts it away for that week", async () => {
  dismissRecap.mockResolvedValue();
  const onDismissed = show();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  await waitFor(() => expect(onDismissed).toHaveBeenCalled());
  expect(dismissRecap).toHaveBeenCalledWith("2026-12-14", toDateKey());
});

test("stays when putting away fails", async () => {
  dismissRecap.mockRejectedValue(new Error("offline"));
  const onDismissed = show();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  await waitFor(() => expect(mockToast).toHaveBeenCalled());
  expect(onDismissed).not.toHaveBeenCalled();
});

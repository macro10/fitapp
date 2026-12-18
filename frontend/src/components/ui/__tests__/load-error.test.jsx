import { fireEvent, render, screen } from "@testing-library/react";
import { LoadError, loadErrorReason } from "../load-error";

describe("LoadError", () => {
  it("names what failed and retries", () => {
    const onRetry = jest.fn();
    render(<LoadError title="Couldn't load exercises" error={{ response: { status: 500 } }} onRetry={onRetry} />);
    expect(screen.getByRole("heading", { name: "Couldn't load exercises" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("says check your connection when the request never got an answer", () => {
    expect(loadErrorReason({ message: "Network Error" })).toMatch(/check your connection/i);
    expect(loadErrorReason(undefined)).toMatch(/check your connection/i);
    expect(loadErrorReason({ response: { status: 503 } })).toMatch(/on our side/i);
  });
});

import { act, render, screen } from "@testing-library/react";
import { RELEASE_MS, nearestIndex, useChartTouch } from "../useChartTouch";
import { pointer, setBox } from "../../testUtils/pointer";

function Chart({ xs = [0, 50, 100], dataId }) {
  const { held, touchProps } = useChartTouch((px) => nearestIndex(xs, px), dataId);
  return <div data-testid="plot" {...touchProps}>{held ?? "total"}</div>;
}

const setup = (props) => {
  const view = render(<Chart {...props} />);
  const plot = screen.getByTestId("plot");
  setBox(plot, { left: 10, width: 100 });
  return { plot, ...view };
};
const wait = (ms) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("nearestIndex picks the closest point and skips points that are not drawn", () => {
  expect(nearestIndex([0, 50, 100], 74)).toBe(1);
  expect(nearestIndex([0, 50, 100], 76)).toBe(2);
  expect(nearestIndex([0, 50, 100], -30)).toBe(0);
  expect(nearestIndex([undefined, 50], 0)).toBe(1);
  expect(nearestIndex([], 5)).toBeNull();
});

test("press and drag follow the finger; letting go keeps the point for a moment", () => {
  const { plot } = setup();
  pointer(plot, "pointerdown", 62);
  expect(plot).toHaveTextContent("1");
  pointer(plot, "pointermove", 300);
  expect(plot).toHaveTextContent("2");
  pointer(plot, "pointerup", 300);
  wait(RELEASE_MS - 1);
  expect(plot).toHaveTextContent("2");
  wait(1);
  expect(plot).toHaveTextContent("total");
});

test("a new press during the release holds on", () => {
  const { plot } = setup();
  pointer(plot, "pointerdown", 10);
  pointer(plot, "pointerup", 10);
  wait(RELEASE_MS - 100);
  pointer(plot, "pointerdown", 110);
  wait(RELEASE_MS * 2);
  expect(plot).toHaveTextContent("2");
});

test("a scroll that takes over (pointercancel) clears at once", () => {
  const { plot } = setup();
  pointer(plot, "pointerdown", 62);
  pointer(plot, "pointercancel");
  expect(plot).toHaveTextContent("total");
});

test("the mouse needs no press and keeps the point until it leaves", () => {
  const { plot } = setup();
  const mouse = { pointerType: "mouse", buttons: 0 };
  pointer(plot, "pointermove", 62, mouse);
  expect(plot).toHaveTextContent("1");
  pointer(plot, "pointerup", 62, mouse);
  wait(RELEASE_MS * 2);
  expect(plot).toHaveTextContent("1");
  pointer(plot, "pointerout", 0, { ...mouse, relatedTarget: document.body });
  wait(RELEASE_MS);
  expect(plot).toHaveTextContent("total");
});

test("a second finger and the right mouse button are ignored", () => {
  const { plot } = setup();
  pointer(plot, "pointerdown", 10);
  pointer(plot, "pointermove", 110, { isPrimary: false });
  expect(plot).toHaveTextContent("0");
  pointer(plot, "pointercancel");
  pointer(plot, "pointerdown", 110, { pointerType: "mouse", button: 2, buttons: 2 });
  expect(plot).toHaveTextContent("total");
});

test("vertical scrolling stays with the browser, and nothing is focusable or selectable", () => {
  const { plot } = setup();
  expect(plot.style.touchAction).toBe("pan-y");
  expect(plot.style.userSelect).toBe("none");
  expect(plot).not.toHaveAttribute("tabindex");
  expect(pointer(plot, "pointerdown", 10)).toBe(true); // not prevented
});

test("other data clears the held point", () => {
  const { plot, rerender } = setup({ dataId: "a" });
  pointer(plot, "pointerdown", 62);
  rerender(<Chart dataId="a" />);
  expect(plot).toHaveTextContent("1");
  rerender(<Chart dataId="b" />);
  expect(plot).toHaveTextContent("total");
  pointer(plot, "pointermove", 110);
  expect(plot).toHaveTextContent("2");
});

test("a finger is captured on press, so lifting it outside still releases; a mouse and a second finger are not", () => {
  const { plot } = setup();
  plot.setPointerCapture = jest.fn();
  pointer(plot, "pointerdown", 62, { pointerType: "mouse" });
  pointer(plot, "pointerdown", 62, { pointerId: 8, isPrimary: false });
  expect(plot.setPointerCapture).not.toHaveBeenCalled();
  pointer(plot, "pointerdown", 62, { pointerId: 7 });
  expect(plot.setPointerCapture).toHaveBeenCalledWith(7);
  plot.setPointerCapture = () => { throw new Error("NotFoundError"); }; // the pointer is already gone
  pointer(plot, "pointerdown", 110);
  expect(plot).toHaveTextContent("2");
});

test("leaving the screen during the release leaves no timer behind", () => {
  const { plot, unmount } = setup();
  pointer(plot, "pointerdown", 62);
  pointer(plot, "pointerup", 62);
  expect(jest.getTimerCount()).toBe(1);
  unmount();
  expect(jest.getTimerCount()).toBe(0);
});

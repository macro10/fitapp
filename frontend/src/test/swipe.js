// Touch gestures in jsdom, for anything built on ui/swipeable-row
import { act, fireEvent } from '@testing-library/react';

const ROW_WIDTH = 340;

// jsdom has no PointerEvent, so coordinates would be dropped
class TestPointerEvent extends MouseEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

let restore = null;

/** A touch phone with Reduce Motion on, until the end of the test. Call before rendering. */
export function touchPhone() {
  const { matchMedia, PointerEvent } = window;
  const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  restore = () => {
    window.matchMedia = matchMedia;
    window.PointerEvent = PointerEvent;
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth);
  };
  window.matchMedia = (query) => ({
    matches: true, media: query,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
  });
  window.PointerEvent = TestPointerEvent;
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: ROW_WIDTH });
}

afterEach(() => {
  restore?.();
  restore = null;
});

/** A finger down and moved, not let go. */
export function drag(element, { from = 300, dx, dy = 0 }) {
  fireEvent.pointerDown(element, { clientX: from, clientY: 100, button: 0 });
  fireEvent.pointerMove(element, { clientX: from + dx / 2, clientY: 100 + dy / 2 });
  fireEvent.pointerMove(element, { clientX: from + dx, clientY: 100 + dy });
}

export async function swipe(element, options) {
  drag(element, options);
  fireEvent.pointerUp(element);
  // the click guard ends in the next task
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
}

/** A half swipe: the row rests open with its action showing. */
export const swipeOpen = (element) => swipe(element, { dx: -80 });

export function tap(element) {
  fireEvent.pointerDown(element, { clientX: 200, clientY: 100, button: 0 });
  fireEvent.pointerUp(element, { clientX: 200, clientY: 100 });
  fireEvent.mouseDown(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

// Pointer events for jsdom, which has no PointerEvent (fireEvent would drop clientX and pointerType).
import { fireEvent } from "@testing-library/react";

class TestPointerEvent extends MouseEvent {
  constructor(type, init = {}) {
    super(type, init);
    Object.assign(this, { pointerId: init.pointerId ?? 1, pointerType: init.pointerType ?? "touch", isPrimary: init.isPrimary ?? true });
  }
}

/** Fires pointerdown | pointermove | pointerup | pointercancel | pointerout at `x`; a pressed touch unless `init` says otherwise. */
export function pointer(el, type, x = 0, init = {}) {
  const buttons = type === "pointerdown" || type === "pointermove" ? 1 : 0;
  return fireEvent(el, new TestPointerEvent(type, { bubbles: true, cancelable: true, clientX: x, buttons, ...init }));
}

/** Gives an element a width (jsdom has no layout). */
export function setBox(el, { left = 0, width }) {
  el.getBoundingClientRect = () => ({ left, width, right: left + width, top: 0, bottom: 100, height: 100, x: left, y: 0 });
}

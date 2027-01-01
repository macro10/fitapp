import { useEffect, useRef } from "react";

const HOLD_MS = 400;
const MOVED_PX = 10;

/** Handlers for a button that can be tapped or held. A finger that moves is scrolling; the click after a hold is no tap. */
export function useHold({ onTap, onHold }) {
  const timer = useRef(null);
  const start = useRef(null);
  const held = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    onPointerDown: (event) => {
      cancel();
      held.current = false;
      if (event.button) return; // not the main one
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => {
        held.current = true;
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (event) => {
      if (!start.current) return;
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > MOVED_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (event) => event.preventDefault(), // the phone's own menu
    onClick: (event) => {
      cancel();
      const afterHold = held.current && event.detail !== 0; // 0: from the keyboard or a screen reader
      held.current = false;
      if (!afterHold) onTap();
    },
  };
}

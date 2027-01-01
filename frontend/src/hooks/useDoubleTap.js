import { useEffect, useRef } from "react";

const WAIT_MS = 300;
const NEAR_PX = 30;
const TAPS = ["pointerdown", "click"]; // the press too: a slow or held one must not be overtaken by the open

/**
 * An onClick for a link that can also be double tapped. Where `isInside(event)`, a single tap opens the link after a short
 * wait and a second one near it calls `onDoubleTap` instead. Everything else opens at once: taps outside, the keyboard and
 * screen readers (detail 0), and clicks for a new tab. Scrolling makes no click, so it is never a tap. A tap anywhere but on
 * the link ends the wait: nothing opens. Without `onDoubleTap` a second tap only starts the wait again, so that it can't land
 * on the page that the first one opened.
 */
export function useDoubleTap({ enabled = true, isInside = () => true, onDoubleTap }) {
  const endWait = useRef(null); // set during a wait
  const first = useRef(null); // the tap that waits for a second one
  const opening = useRef(false);
  useEffect(() => () => endWait.current?.(), []);

  const wait = (link, then) => {
    endWait.current?.();
    let timer;
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        endWait.current();
        then?.();
      }, WAIT_MS);
    };
    const onTap = ({ target, type }) => {
      if (!link.contains(target)) endWait.current?.();
      else if (type === "pointerdown") start(); // time for its click
    };
    start();
    TAPS.forEach((type) => document.addEventListener(type, onTap, true));
    endWait.current = () => {
      clearTimeout(timer);
      TAPS.forEach((type) => document.removeEventListener(type, onTap, true));
      endWait.current = null;
    };
  };

  return (event) => {
    if (opening.current) return; // our own click below
    const otherClick = event.detail === 0 || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (!enabled || otherClick || !isInside(event)) {
      endWait.current?.();
      return;
    }
    event.preventDefault();
    const { clientX: x, clientY: y, currentTarget: link } = event;
    const before = first.current;
    if (endWait.current && !before) return wait(link); // more taps right after a double tap
    if (onDoubleTap && endWait.current && Math.hypot(x - before.x, y - before.y) <= NEAR_PX) {
      first.current = null;
      wait(link);
      onDoubleTap();
      return;
    }
    first.current = { x, y };
    const page = window.location.href;
    wait(link, () => {
      if (!link.isConnected || window.location.href !== page) return; // left meanwhile
      opening.current = true;
      link.click(); // as the link itself would
      opening.current = false;
    });
  };
}

// How much of the window's bottom the on-screen keyboard covers, so a bottom sheet with a typed field can sit above it.
// iOS never resizes the page for the keyboard and Android Chrome no longer does: only window.visualViewport tells.
import { useEffect, useState } from "react";

const NONE = { inset: 0, height: null };

function measure() {
  const viewport = window.visualViewport;
  if (!viewport) return NONE;
  // pinch-zoomed: the visual viewport is smaller without any keyboard
  if ((viewport.scale ?? 1) > 1.01) return { inset: 0, height: null };
  return {
    inset: Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)),
    height: Math.round(viewport.height),
  };
}

/** `{ inset, height }` in px: the covered part of the bottom, and the height still visible (null = unknown). Off while `active` is false. */
export function useKeyboardInset(active = true) {
  const [state, setState] = useState(() => (active ? measure() : NONE));
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) {
      setState(NONE);
      return undefined;
    }
    const update = () => {
      const next = measure();
      setState((prev) => (prev.inset === next.inset && prev.height === next.height ? prev : next));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);
  return state;
}

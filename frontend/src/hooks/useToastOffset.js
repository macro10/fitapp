import { useLayoutEffect } from "react";

// Heights of mounted bottom chrome (action bars, nav); toasts sit above the tallest.
const heights = new Map();
let nextId = 0;

function apply() {
  const max = Math.max(0, ...heights.values());
  const root = document.documentElement.style;
  if (max > 0) {
    root.setProperty("--toast-offset", `${max}px`);
    root.setProperty("--toast-safe-area", "0px"); // the chrome already clears the home indicator
  } else {
    root.removeProperty("--toast-offset");
    root.removeProperty("--toast-safe-area");
  }
}

/** Registers `ref`'s element as fixed/sticky bottom chrome so the toast viewport stacks above it. */
export function useToastOffset(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const id = nextId++;
    // Distance from the bar's top edge to the viewport bottom (not just its height):
    // a sticky bar on a short page sits above the bottom.
    const measure = () => {
      heights.set(id, Math.max(0, window.innerHeight - el.getBoundingClientRect().top));
      apply();
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
      heights.delete(id);
      apply();
    };
  }, [ref]);
}

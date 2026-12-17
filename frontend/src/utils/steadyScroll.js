// Keeps what is on screen in place when a quiet refresh changes the height of something above it.
// iOS Safari has no scroll anchoring of its own; Chrome's is off meanwhile, or both would correct.
import { flushSync } from "react-dom";

const SAMPLES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]; // of the screen height, from the top

/** Headers, tab bars and sheets stay put whatever the page does. */
function floats(element) {
  for (let e = element; e; e = e.parentElement) {
    if (["fixed", "sticky"].includes(getComputedStyle(e).position)) return true;
  }
  return false;
}

/** Elements that start on screen, topmost first. One that starts above it may itself grow out of sight. */
function onScreen() {
  return SAMPLES
    .map((part) => document.elementFromPoint(window.innerWidth / 2, window.innerHeight * part))
    .filter((element) => element && !floats(element))
    .map((element) => ({ element, top: element.getBoundingClientRect().top }))
    .filter(({ top }) => top >= 0);
}

/** Runs `change` (a state update) and renders it at once, then scrolls by as much as the content moved. */
export function keepSteady(change) {
  if (!(window.scrollY > 0)) {
    change();
    return;
  }
  const seen = onScreen();
  const { style } = document.documentElement;
  style.overflowAnchor = "none";
  flushSync(change);
  const still = seen.find(({ element }) => element.isConnected);
  const moved = still ? still.element.getBoundingClientRect().top - still.top : 0;
  if (moved) window.scrollBy(0, moved);
  style.overflowAnchor = "";
}

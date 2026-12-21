// The short slide when the user taps to another page (styles: "Page motion" in index.css).
//
// The browser takes a picture of the old page, `navigate` runs, and once the new page is there (`pageShown`)
// the two pictures slide. Only navigation that comes through `slidePage` moves; a swipe never does, iOS plays
// its own. Motion never holds anything up: a tap, a key, a swipe or the next navigation ends it at once, and
// without support or with Reduce Motion `navigate` simply runs.
import { TAB_PATHS } from "../constants/tabs";

const START_TIMEOUT = 100; // the browser is slow to take the first picture: go without motion
const SHOW_TIMEOUT = 300; // the screen stands still until the new page is there. Both fit in useGoBack's wait

let current = null; // the slide under way
let waiting = []; // afterSlide callbacks

const isTab = (pathname) => TAB_PATHS.includes(pathname);

/** Does opening `to` from `from` slide? Tabs are siblings, and login and logout aren't a step anywhere. */
export const opensForward = (from, to) =>
  from !== to && !(isTab(from) && isTab(to)) && from !== "/auth" && to !== "/auth";

const canSlide = () =>
  typeof document.startViewTransition === "function" &&
  document.visibilityState === "visible" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Ends the slide under way, if any; a navigation still waiting for its picture happens now. */
export function endSlide() {
  if (!current) return;
  const slide = current;
  current = null;
  clearTimeout(slide.timer);
  window.removeEventListener("pointerdown", endSlide, true);
  window.removeEventListener("keydown", endSlide, true);
  delete document.documentElement.dataset.slide;
  slide.transition?.skipTransition();
  slide.go();
  slide.shown();
  const run = waiting;
  waiting = [];
  run.forEach((callback) => callback());
}

/** Runs `navigate` with a slide: "forward" (the new page comes in over the old) or "back" (the old one goes). */
export function slidePage(direction, navigate) {
  endSlide();
  if (!canSlide()) {
    navigate();
    return;
  }

  const slide = { left: false, arrived: false, stopover: false };
  const newPage = new Promise((resolve) => { slide.shown = resolve; });
  slide.go = () => {
    if (slide.left) return;
    slide.left = true;
    slide.navigating = true;
    try {
      navigate();
    } finally {
      slide.navigating = false;
    }
  };
  current = slide;

  document.documentElement.dataset.slide = direction;
  window.addEventListener("pointerdown", endSlide, true);
  window.addEventListener("keydown", endSlide, true);
  slide.timer = setTimeout(endSlide, START_TIMEOUT);

  slide.transition = document.startViewTransition(() => {
    if (slide.left) return undefined; // ended before it started
    clearTimeout(slide.timer);
    slide.timer = setTimeout(endSlide, SHOW_TIMEOUT);
    slide.go();
    return newPage;
  });
  const done = () => { if (current === slide) endSlide(); };
  slide.transition.ready.catch(() => {}); // rejects when it is skipped
  slide.transition.finished.then(done, done);
}

/** Runs `callback` once no slide is under way (at once when none is), for a window scroll a page does by itself.
 * Returns a cancel, for an effect's cleanup. */
export function afterSlide(callback) {
  if (!current) {
    callback();
    return () => {};
  }
  waiting.push(callback);
  return () => { waiting = waiting.filter((c) => c !== callback); };
}

/** True while a slide's own navigation runs: a navigation made inside it is already part of that slide. */
export const insideSlide = () => !!current?.navigating;

/** Before a navigation without a slide: one that is still waiting for its picture goes first. */
export function keepOrder() {
  if (current && !current.left) endSlide();
}

/** The page that shows next is only passed through: the slide waits for the one after it. */
export function passThrough() {
  if (current && !current.arrived) current.stopover = true;
}

/** A page has been rendered, with its scroll set. `type` is how we got there (React Router's). */
export function pageShown(type) {
  if (!current) return;
  if (current.stopover) {
    current.stopover = false;
  } else if (current.left && !current.arrived) {
    current.arrived = true;
    clearTimeout(current.timer);
    current.shown();
  } else if (type === "POP") {
    endSlide(); // a swipe or the browser's back
  }
}

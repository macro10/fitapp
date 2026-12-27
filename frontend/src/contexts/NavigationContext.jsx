import { Component, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Navigate, UNSAFE_NavigationContext as RouterNavigation, useInRouterContext, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { countScreen } from "../utils/healthSignals";
import { getKept, keepPlace, keptSince, placeOf, setKept, subscribeKept } from "../utils/keptPages";
import { parentOf } from "../utils/navParents";
import { insideSlide, keepOrder, opensForward, pageShown, slidePage } from "../utils/pageMotion";
import { TAB_PATHS } from "../constants/tabs";
import { traceNav } from "../utils/navTrace";

// The one navigation module (back-nav spec): screens are history entries, and only this file moves through history.
const STEP_TIMEOUT = 500; // a step back that happens takes far less; iOS can restore the app without its history
const LAST_TAB_KEY = "navLastTab";
const OVERLAY = "overlay:"; // screen state names of open overlays
const TAB_SCREENS = "nav-tab-screens"; // kept (cleared on logout): { [tab path]: its last screen }

/** The tab a screen belongs to (the root of its parents), or null (logger, auth). */
export function tabOf(pathname) {
  let path = pathname;
  for (let up = parentOf(path); up; up = parentOf(path)) path = up;
  return TAB_PATHS.includes(path) ? path : null;
}

const NavigationContext = createContext(null);

// React Router's own entry, when the router is the browser's (`idx`, `key`); memory routers have none.
const browserEntry = (key) => {
  const state = window.history.state;
  return state && state.key === key ? state : null;
};

// Each move is traced once, at its first sight: the Keeper (before it restores the scroll) or the stack effect.
let tracedKey = null;
function traceMove(key, type, path) {
  if (key === tracedKey) return;
  tracedKey = key;
  traceNav(type === "PUSH" ? "push" : type === "REPLACE" ? "replace" : "pop", { path });
}

// A class for getSnapshotBeforeUpdate: the only moment that still has the old page's scroll position.
class Keeper extends Component {
  componentDidMount() {
    window.history.scrollRestoration = "manual";
  }

  getSnapshotBeforeUpdate(prev) {
    const { navKey, move, path } = this.props;
    if (prev.navKey !== navKey) traceMove(navKey, move, path);
    if (prev.page !== this.props.page) keepPlace(prev.page, window.scrollY);
    return null;
  }

  componentDidUpdate(prev) {
    const { page, returning } = this.props;
    if (prev.page === page) return;
    const y = returning ? placeOf(page) : 0;
    window.scrollTo(0, y);
    if (returning) traceNav("scroll-restore", { path: page, what: y });
  }

  render() {
    return null;
  }
}

/**
 * The only code that moves the scroll on navigation. Going back, or to a tab, shows the page where it was left;
 * a newly opened page starts at the top. History entries of the same page (an open sheet) leave it alone.
 */
export function ScrollKeeper() {
  const { pathname, search, state, key } = useLocation();
  const move = useNavigationType();
  const returning = move === "POP" || TAB_PATHS.includes(pathname) || !!state?.tab;
  return <Keeper page={pathname + search} returning={returning} navKey={key} move={move} path={pathname} />;
}

/**
 * Inside the Router. `seed`: a fresh load on a nested screen puts its parent under it, so back stays in the app
 * (off while logged out: the auth redirect replaces the screen anyway).
 */
export function NavigationProvider({ seed = true, children }) {
  const navigate = useNavigate(); // the Router's own: go() decides about the slide itself
  const router = useContext(RouterNavigation);
  const location = useLocation();
  const type = useNavigationType();
  const locationRef = useRef(location);
  locationRef.current = location;
  const fresh = location.key === "default";
  const seedParent = seed && fresh ? parentOf(location.pathname) : null;
  const [ready, setReady] = useState(!seedParent);

  // The app's own picture of the history: entries ({ key, path }, null = not known) and the current one's place.
  const stackRef = useRef(null);
  if (!stackRef.current) {
    const index = browserEntry(location.key)?.idx ?? (fresh ? 0 : 1); // not fresh: something is below
    const entries = Array(index).fill(null).concat({ key: location.key, path: location.pathname });
    stackRef.current = { entries, index };
  }
  const screensRef = useRef(new Map()); // entry key -> { [name]: value }
  const [lastTab, setLastTab] = useState(() => sessionStorage.getItem(LAST_TAB_KEY) || "/");
  const waitingRef = useRef(null);
  const seededRef = useRef(false); // StrictMode runs the effect twice: one parent entry only
  const ownStepRef = useRef(false); // from back()'s step until the provider has seen it

  // A passive effect: it runs after every layout effect, so the Router listens and the layers know where we are
  useEffect(() => {
    if (!seedParent || seededRef.current) return;
    seededRef.current = true;
    const { pathname, search, hash, state } = locationRef.current;
    stackRef.current = { entries: [{ key: null, path: seedParent }], index: 0 };
    navigate(seedParent, { replace: true });
    navigate(pathname + search + hash, { state });
    setReady(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const countedRef = useRef(null);
  useLayoutEffect(() => {
    const stack = stackRef.current;
    const entry = { key: location.key, path: location.pathname };
    const current = stack.entries[stack.index];
    // Health signals: every screen entry counts once (a sheet or dialog is not a location, so it never gets here).
    // The same path again under a new key is the deep-link seed re-entering the page, not a second visit.
    const counted = countedRef.current;
    if (counted?.key !== entry.key) {
      if (counted?.path !== entry.path) countScreen(entry.path);
      countedRef.current = entry;
    }
    if (TAB_PATHS.includes(entry.path)) {
      setLastTab(entry.path);
      sessionStorage.setItem(LAST_TAB_KEY, entry.path);
    }
    const tab = tabOf(entry.path);
    if (tab) setKept(TAB_SCREENS, { ...getKept(TAB_SCREENS), [tab]: entry.path + location.search });
    if (current?.key === entry.key) return; // the first location
    ownStepRef.current = false;
    traceMove(entry.key, type, entry.path);
    if (type === "PUSH") {
      stack.entries = stack.entries.slice(0, stack.index + 1).concat(entry);
      stack.index += 1;
    } else if (type === "REPLACE") {
      stack.entries[stack.index] = entry;
    } else {
      // Left by back or swipe: its overlays don't open again when it is shown again
      const left = stack.entries[stack.index]?.key;
      const kept = left && screensRef.current.get(left);
      if (kept) screensRef.current.set(left, Object.fromEntries(Object.entries(kept).filter(([name]) => !name.startsWith(OVERLAY))));
      const known = stack.entries.findIndex((e) => e?.key === entry.key);
      stack.index = known >= 0 ? known : browserEntry(entry.key)?.idx ?? Math.max(0, stack.index - 1);
      stack.entries[stack.index] = entry;
    }
  }, [location.key, location.pathname, type]);

  // After the effects of everything inside (ScrollKeeper's too): the new page is there, its slide can run
  useLayoutEffect(() => {
    pageShown(type);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(waitingRef.current), []);

  // Logout or another user: forget their screens and last tab
  useEffect(() => {
    let since = keptSince();
    return subscribeKept(() => {
      if (keptSince() === since) return;
      since = keptSince();
      screensRef.current.clear();
      setLastTab("/");
      sessionStorage.removeItem(LAST_TAB_KEY);
    });
  }, []);

  const go = useCallback((to, { state, slide = false } = {}) => {
    const step = () => navigate(to, { state });
    const path = typeof to === "string" ? to.split(/[?#]/)[0] : to.pathname;
    if (insideSlide()) step();
    else if (slide || opensForward(locationRef.current.pathname, path)) slidePage("forward", step);
    else {
      keepOrder();
      step();
    }
  }, [navigate]);

  const replace = useCallback((to, { state, slide = false } = {}) => {
    const { entries, index } = stackRef.current;
    const path = typeof to === "string" ? to.split(/[?#]/)[0] : to.pathname;
    const below = index > 0 ? entries[index - 1] : null;
    // The seeded parent is that screen already (a link to something that isn't there): step back, not a 2nd entry
    const step = below && below.key === null && below.path === path && !state
      ? () => { ownStepRef.current = true; navigate(-1); }
      : () => navigate(to, { replace: true, state });
    if (insideSlide()) step();
    else if (slide) slidePage("forward", step);
    else {
      keepOrder();
      step();
    }
  }, [navigate]);

  /**
   * One step back, or `fallback` / the route table's parent (replacing) when nothing of the app is below.
   * `to`: back to the nearest entry below with that path (skipping the steps in between), else replace with it.
   * `steps`: 2 also leaves the entry below (a deleted workout's page), or `fallback` if there aren't that many.
   */
  const back = useCallback(({ fallback, to, slide = true, steps: want = 1 } = {}) => {
    if (waitingRef.current) return; // a second tap
    const { entries, index } = stackRef.current;
    const from = locationRef.current;
    let steps = index >= want ? want : 0;
    if (to) {
      let i = index - 1;
      while (i >= 0 && entries[i] && entries[i].path !== to) i -= 1;
      steps = i >= 0 && entries[i]?.path === to ? index - i : 0;
    }
    const target = to ?? fallback ?? parentOf(from.pathname);
    const leave = (fn) => (slide ? slidePage("back", fn) : fn());
    if (!steps) {
      if (target) leave(() => navigate(target, { replace: true }));
      return;
    }
    waitingRef.current = true;
    leave(() => {
      waitingRef.current = setTimeout(() => {
        waitingRef.current = null;
        if (locationRef.current.key === from.key && target) leave(() => navigate(target, { replace: true }));
      }, STEP_TIMEOUT);
      ownStepRef.current = true;
      navigate(-steps);
    });
  }, [navigate]);

  // A move back by the browser (back, swipe), not asked by the app: what kind of move to `key` this is
  const browserBack = useCallback((key) => {
    if (ownStepRef.current) return false;
    const { entries, index } = stackRef.current;
    const known = entries.findIndex((e) => e?.key === key);
    const at = known >= 0 ? known : browserEntry(key)?.idx;
    return at != null && at < index;
  }, []);

  const readScreen = useCallback((entry, name) => {
    if (screensRef.current.has(entry)) return screensRef.current.get(entry)[name];
    // A new load of the app (reload, forward back into it after leaving it): its overlays don't open again
    return name.startsWith(OVERLAY) ? undefined : browserEntry(entry)?.screen?.[name];
  }, []);

  const writeScreen = useCallback((entry, name, value) => {
    const next = { ...(screensRef.current.get(entry) ?? browserEntry(entry)?.screen), [name]: value };
    screensRef.current.set(entry, next);
    const state = browserEntry(entry);
    if (state) window.history.replaceState({ ...state, screen: next }, ""); // survives the iOS app being suspended
  }, []);

  useEffect(() => {
    if (!waitingRef.current || waitingRef.current === true) return;
    clearTimeout(waitingRef.current); // the step back happened
    waitingRef.current = null;
  }, [location.key]);

  const value = useMemo(
    () => ({ go, replace, back, browserBack, lastTab, readScreen, writeScreen }),
    [go, replace, back, browserBack, lastTab, readScreen, writeScreen]
  );
  // What the pages navigate with: a tap on a link to a page further in slides forward, like go()
  const pageRouter = useMemo(() => {
    const { navigator } = router;
    return {
      ...router,
      navigator: {
        createHref: (to) => navigator.createHref(to),
        encodeLocation: navigator.encodeLocation && ((to) => navigator.encodeLocation(to)),
        push: (to, ...rest) => {
          const step = () => navigator.push(to, ...rest);
          const path = typeof to === "string" ? to.split(/[?#]/)[0] : to.pathname;
          if (!insideSlide() && opensForward(locationRef.current.pathname, path)) slidePage("forward", step);
          else step();
        },
        replace: (...args) => navigator.replace(...args),
        go: (delta) => navigator.go(delta),
      },
    };
  }, [router]);

  return (
    <NavigationContext.Provider value={value}>
      <RouterNavigation.Provider value={pageRouter}>
        <ScrollKeeper />
        {ready ? children : null}
      </RouterNavigation.Provider>
    </NavigationContext.Provider>
  );
}

/** A redirect while rendering: replaces the screen (the one `<Navigate>` of the app). */
export const Redirect = ({ to, state }) => <Navigate to={to} state={state} replace />;

/** `(key) => bool`: the move to that entry is a step back by the browser (back, swipe), not by the app. */
export const useBrowserBack = () => useContext(NavigationContext)?.browserBack ?? noBrowserBack;
const noBrowserBack = () => false;

/**
 * Outside a NavigationProvider (gallery, unit tests of one page): react-router's navigate, no slide, no trace.
 * `back` steps back if the router has an entry below, else replaces with `to` / `fallback`.
 */
function usePlainNav() {
  const navigate = useNavigate();
  const { key } = useLocation();
  return useMemo(() => ({
    go: (to, { state } = {}) => navigate(to, { state }),
    replace: (to, { state } = {}) => navigate(to, { state, replace: true }),
    back: ({ fallback = "/", to, steps = 1 } = {}) => {
      if (key !== "default") navigate(-steps);
      else navigate(to ?? fallback, { replace: true });
    },
  }), [navigate, key]);
}

/** `{ go(to, { state, slide }), replace(to, { state, slide }), back({ fallback, to, slide }) }` */
export function useNav() {
  const context = useContext(NavigationContext);
  const plain = usePlainNav(); // cheap; only used outside the provider
  return useMemo(() => (context ? { go: context.go, replace: context.replace, back: context.back } : plain),
    [context?.go, context?.replace, context?.back, plain]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A page's back arrow: `back({ fallback, ...options })` (options: `to`, `slide`). */
export function useBack(fallback = "/", options = {}) {
  const { back } = useNav();
  return () => back({ fallback, ...options });
}

/** The last tab shown, read outside React: a new workout's start tab. */
export const lastTabNow = () => sessionStorage.getItem(LAST_TAB_KEY) || "/";

/** The last tab shown: where Done returns to for drafts saved without a start tab. */
export const useLastTab = () => useContext(NavigationContext)?.lastTab ?? lastTabNow();

const PLAIN_STATE = { readScreen: () => undefined, writeScreen: () => {} };

/** The screen a bottom tab opens: the last one shown in that tab, else the tab itself. */
export function useTabScreen(tab) {
  const screens = useSyncExternalStore(subscribeKept, () => getKept(TAB_SCREENS));
  return screens?.[tab] ?? tab;
}

/** Like useState, but kept per history entry: coming back to the entry shows it as it was left. */
export function useScreenState(name, initial) {
  const context = useContext(NavigationContext);
  const { readScreen, writeScreen } = context ?? PLAIN_STATE; // outside the app (gallery, unit tests): plain state
  // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed for the life of a tree
  const entry = useInRouterContext() ? useLocation().key : "none";
  const read = (at) => {
    const kept = readScreen(at, name);
    return kept === undefined ? initial : kept;
  };
  const [held, setHeld] = useState(() => ({ entry, value: read(entry) }));
  let current = held;
  if (held.entry !== entry) { // the same screen, a new entry
    current = { entry, value: read(entry) };
    setHeld(current);
  }
  const set = useCallback((next) => setHeld((h) => {
    const value = typeof next === "function" ? next(h.value) : next;
    writeScreen(h.entry, name, value);
    return { entry: h.entry, value };
  }), [name, writeScreen]);
  return [current.value, set];
}

/**
 * `[open, setOpen]` of a named sheet (or dialog): not a history entry, but kept in screen state, so coming back
 * to the screen opens it again when the user left it through a link inside it. Leaving by back or swipe doesn't.
 */
export const useSheetState = (name) => useScreenState(OVERLAY + name, false);

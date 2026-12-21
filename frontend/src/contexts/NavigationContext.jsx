import { Component, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { UNSAFE_NavigationContext as RouterNavigation, useInRouterContext, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { getKept, keepPlace, placeOf, setKept, subscribeKept } from "../utils/keptPages";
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

  // A passive effect: it runs after every layout effect, so the Router listens and the layers know where we are
  useEffect(() => {
    if (!seedParent) return;
    const { pathname, search, hash, state } = locationRef.current;
    stackRef.current = { entries: [{ key: null, path: seedParent }], index: 0 };
    navigate(seedParent, { replace: true });
    navigate(pathname + search + hash, { state });
    setReady(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const stack = stackRef.current;
    const entry = { key: location.key, path: location.pathname };
    const current = stack.entries[stack.index];
    if (TAB_PATHS.includes(entry.path)) {
      setLastTab(entry.path);
      sessionStorage.setItem(LAST_TAB_KEY, entry.path);
    }
    const tab = tabOf(entry.path);
    if (tab) setKept(TAB_SCREENS, { ...getKept(TAB_SCREENS), [tab]: entry.path + location.search });
    if (current?.key === entry.key) return; // the first location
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

  const replace = useCallback((to, { state } = {}) => {
    keepOrder();
    navigate(to, { replace: true, state });
  }, [navigate]);

  /**
   * One step back, or `fallback` / the route table's parent (replacing) when nothing of the app is below.
   * `to`: back to the nearest entry below with that path (skipping the steps in between), else replace with it.
   */
  const back = useCallback(({ fallback, to, slide = true } = {}) => {
    if (waitingRef.current) return; // a second tap
    const { entries, index } = stackRef.current;
    const from = locationRef.current;
    let steps = index > 0 ? 1 : 0;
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
        if (locationRef.current.key === from.key && target) navigate(target, { replace: true });
      }, STEP_TIMEOUT);
      navigate(-steps);
    });
  }, [navigate]);

  const readScreen = useCallback((entry, name) => {
    const kept = screensRef.current.get(entry) ?? browserEntry(entry)?.screen;
    return kept?.[name];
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
    () => ({ go, replace, back, lastTab, readScreen, writeScreen }),
    [go, replace, back, lastTab, readScreen, writeScreen]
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

const useNavigation = () => {
  const context = useContext(NavigationContext);
  if (!context) throw new Error("Navigation hooks need a NavigationProvider");
  return context;
};

/** `{ go(to, { state, slide }), replace(to, { state }), back({ fallback, to, slide }) }` */
export function useNav() {
  const { go, replace, back } = useNavigation();
  return useMemo(() => ({ go, replace, back }), [go, replace, back]);
}

/** The last tab shown, read outside React: a new workout's start tab. */
export const lastTabNow = () => sessionStorage.getItem(LAST_TAB_KEY) || "/";

/** The last tab shown: where Done returns to for drafts saved without a start tab. */
export const useLastTab = () => useNavigation().lastTab;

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

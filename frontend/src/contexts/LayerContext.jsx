// Open sheets, dialogs, menus and workout steps ("layers") are steps for back (docs/adr/0006).
//
// Each open layer has one history entry above its page, at the same URL, with its depth in
// `state.layer` (1 = first layer; the page itself has none). LayerProvider compares that depth with
// the layers that are open: too deep goes back, too shallow pushes. A reload, forward into a closed
// layer or a layer that refuses to close all come right through that one comparison.
//
// Screens don't notice: below the provider `useLocation` gives the page's own location, and
// navigating away takes the place of the layer entries.
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from "react";
import {
  UNSAFE_LocationContext as LocationContext,
  UNSAFE_NavigationContext as NavigationContext,
  useLocation,
  useNavigationType,
} from "react-router-dom";
import { keepOrder, opensForward, pageShown, slidePage } from "../utils/pageMotion";

const LayerContext = createContext(null);
const GO_TIMEOUT = 1000; // history.go() past either end never answers

const depthOf = (location) => location.state?.layer || 0;
const sameUrl = (a, b) => a.pathname === b.pathname && a.search === b.search;

function withoutLayer(location) {
  if (!depthOf(location)) return location;
  const { layer, ...rest } = location.state;
  return { ...location, state: Object.keys(rest).length ? rest : null };
}

/** The part that talks to history. `rerender` runs `settle` again after the next commit. */
function createLayerHistory(rerender) {
  let router; // React Router's own navigator
  let location; // the entry we are on, layer entries included
  let depth = 0; // its depth, known before React has rendered it
  let open = []; // open layers, oldest first
  let settled = []; // the ones that have had their entry; a new one isn't closed by an earlier back
  let waiting = null; // timer while history.go() is under way
  let queue = []; // navigations asked for meanwhile

  const go = (delta, onTimeout) => {
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      waiting = null;
      onTimeout?.();
      rerender();
    }, GO_TIMEOUT);
    router.go(delta);
  };

  const enqueue = (navigation) => {
    keepOrder();
    queue.push(navigation);
    runQueue();
  };
  const runQueue = () => {
    while (queue.length && !waiting) queue.shift()();
  };

  const push = (to, state, options) => {
    if (depth > 1) {
      queue.unshift(() => push(to, state, options));
      go(1 - depth);
      return;
    }
    const method = depth ? "replace" : "push"; // the new page takes the layer's entry
    depth = 0;
    router[method](to, state, options);
  };

  const replace = (to, state, options) => {
    if (depth) {
      queue.unshift(() => replace(to, state, options));
      go(-depth);
      return;
    }
    // A page that only changes its own state keeps its layers: they get new entries
    if (sameUrl({ search: "", ...to }, location)) settled = [];
    router.replace(to, state, options);
  };

  const goBy = (delta) => {
    if (delta < 0 && depth) go(delta - depth);
    else router.go(delta);
  };

  // The entry has nothing below it (the app was restored without its history): make it the page
  const becomePage = () => {
    depth = 0;
    router.replace(location, withoutLayer(location).state);
  };

  const settle = () => {
    if (queue.length) {
      runQueue(); // it moves us, and that commit settles the rest
      return;
    }
    if (waiting) return;

    const closing = settled.slice(depth).filter((layer) => open.includes(layer));
    settled = settled.slice(0, depth);
    if (closing.length) {
      closing.reverse().forEach((layer) => layer.close());
      rerender(); // whoever is still open then has refused, and gets an entry again
      return;
    }

    if (depth > open.length) {
      go(open.length - depth, becomePage);
    } else {
      while (depth < open.length) {
        depth += 1;
        router.push(
          { pathname: location.pathname, search: location.search, hash: location.hash },
          { ...location.state, layer: depth }
        );
      }
    }
    settled = [...open];
  };

  return {
    add(layer) {
      open = [...open, layer];
      rerender();
      return () => {
        open = open.filter((other) => other !== layer);
        rerender();
      };
    },
    /** Where we are. */
    track(nextRouter, nextLocation, type) {
      router = nextRouter;
      if (nextLocation !== location) {
        location = nextLocation;
        depth = depthOf(location);
        if (type === "POP") {
          clearTimeout(waiting);
          waiting = null;
        }
      }
    },
    settle,
    stop() {
      clearTimeout(waiting);
      waiting = null;
    },
    navigator: {
      push: (to, ...rest) => {
        const open = () => enqueue(() => push(to, ...rest));
        if (opensForward(location.pathname, to.pathname)) slidePage("forward", open);
        else open();
      },
      replace: (...args) => enqueue(() => replace(...args)),
      go: (delta) => enqueue(() => goBy(delta)),
    },
  };
}

/** Goes right inside the Router, around everything that navigates or opens layers. */
export function LayerProvider({ children }) {
  const navigation = useContext(NavigationContext);
  const location = useLocation();
  const type = useNavigationType();
  const { navigator: router } = navigation;
  const [tick, setTick] = useState(0);
  const [layers] = useState(() => {
    const created = createLayerHistory(() => setTick((n) => n + 1));
    created.track(router, location, type); // known before any child's effect navigates (they run first)
    return created;
  });

  useLayoutEffect(() => {
    layers.track(router, location, type); // also the first time: a redirect may follow at once
    // The Router starts listening to history after this first effect
    if (tick === 0) setTick(1);
    else layers.settle(); // after every commit that moved us or changed what is open
  }, [layers, router, location, type, tick]);
  useEffect(() => layers.stop, [layers]);

  // What the pages see: opening and closing layers changes nothing for them
  const pageRef = useRef(null);
  const page = useMemo(() => {
    const last = pageRef.current;
    const stays = last && (depthOf(location) ? sameUrl(last.location, location) : last.location.key === location.key);
    return stays ? last : { location: withoutLayer(location), navigationType: type };
  }, [location, type]);
  useLayoutEffect(() => {
    pageRef.current = page;
    pageShown(page.navigationType); // after the effects of everything inside, ScrollKeeper's too
  }, [page]);

  const pageNavigation = useMemo(
    () => ({
      ...navigation,
      navigator: {
        createHref: (to) => router.createHref(to),
        encodeLocation: router.encodeLocation && ((to) => router.encodeLocation(to)),
        ...layers.navigator,
      },
    }),
    [navigation, router, layers]
  );

  return (
    <LayerContext.Provider value={layers}>
      <NavigationContext.Provider value={pageNavigation}>
        <LocationContext.Provider value={page}>{children}</LocationContext.Provider>
      </NavigationContext.Provider>
    </LayerContext.Provider>
  );
}

/**
 * Makes something open a step for back, which calls `onClose`. Staying open after that refuses it.
 * Closing it any other way removes the step. Without a LayerProvider (tests) it does nothing.
 */
export function useLayer(open, onClose) {
  const layers = useContext(LayerContext);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; });
  useLayoutEffect(() => {
    if (!layers || !open) return undefined;
    return layers.add({ close: () => closeRef.current?.() });
  }, [layers, open]);
}

/** A Radix root (Dialog, AlertDialog, Popover, Select) that is a layer while it is open. */
export function withLayer(Root) {
  return function LayerRoot({ open: controlled, defaultOpen = false, onOpenChange, ...props }) {
    const [own, setOwn] = useState(defaultOpen);
    const open = controlled ?? own;
    const change = useCallback((next) => {
      setOwn(next);
      onOpenChange?.(next);
    }, [onOpenChange]);
    useLayer(open, () => change(false));
    return <Root {...props} open={open} onOpenChange={change} />;
  };
}

import { useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useBrowserBack, useNav } from "../contexts/NavigationContext";
import { passThrough } from "../utils/pageMotion";

const isSummary = (pathname) => /^\/workouts\/[^/]+\/summary$/.test(pathname);

/**
 * Back (by the browser) from a finished workout's summary shows Home, with the new workout, also when the workout
 * was started from another page. Before paint, so that page isn't seen. Done's own step back is left alone.
 */
export default function LeaveSummary() {
  const { pathname, state, key } = useLocation();
  const nav = useNav();
  const browserBack = useBrowserBack();
  const lastRef = useRef(null);

  useLayoutEffect(() => {
    const last = lastRef.current;
    lastRef.current = pathname;
    if (!last || !isSummary(last) || pathname === "/" || !browserBack(key)) return;
    passThrough();
    if (state?.fromHome) nav.back(); // Home is right below that tab
    else nav.replace("/");
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}

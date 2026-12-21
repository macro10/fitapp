import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { passThrough } from "../utils/pageMotion";

const isSummary = (pathname) => /^\/workouts\/[^/]+\/summary$/.test(pathname);

/**
 * Back from a finished workout's summary shows Home, with the new workout, also when the workout was
 * started from another page. Before paint, so that page isn't seen.
 */
let byDone = false;
/** Done takes the user to the start tab itself: that leave isn't turned into Home. */
export const leaveSummaryByDone = () => { byDone = true; };

export default function LeaveSummary() {
  const { pathname, state } = useLocation();
  const type = useNavigationType();
  const navigate = useNavigate();
  const lastRef = useRef(null);

  useLayoutEffect(() => {
    const last = lastRef.current;
    const idx = window.history.state?.idx; // React Router's entry number: lower is back, higher is forward
    lastRef.current = { pathname, idx };
    if (byDone && last && isSummary(last.pathname) && pathname !== last.pathname) {
      byDone = false;
      return;
    }
    if (type !== "POP" || !last || !isSummary(last.pathname) || !(idx < last.idx) || pathname === "/") return;
    passThrough();
    if (state?.fromHome) navigate(-1); // Home is right below that tab
    else navigate("/", { replace: true });
  }, [pathname, state, type, navigate]);

  return null;
}

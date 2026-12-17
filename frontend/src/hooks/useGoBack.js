import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { slidePage } from "../utils/pageMotion";

const STEP_TIMEOUT = 500; // a step back that happens takes far less

// React Router numbers its history entries (`idx`, 0 = nothing of the app below); open layers
// (docs/adr/0006) have entries above their page. Other routers than the browser's have no `idx`.
const hasPagesBelow = (key, steps) => {
  const { idx, usr } = window.history.state || {};
  return idx == null ? key !== "default" : idx - (usr?.layer || 0) >= steps;
};

/**
 * A page's back arrow: the same step as a swipe, or `fallback` if the page was opened with nothing below it.
 * Also `fallback` if the step doesn't happen: iOS can restore the app without its history, but with `idx`.
 * `steps`: 2 also leaves the page below, when that one is gone too.
 */
export default function useGoBack(fallback = "/", { slide = true, steps = 1 } = {}) {
  const navigate = useNavigate();
  const leave = (go) => (slide ? slidePage("back", go) : go()); // `slide: false` between tabs, which are siblings
  const { key } = useLocation();
  const onPageRef = useRef(false);
  const waitingRef = useRef(null); // from the tap until this page is left: true, then the timer of the step back

  useEffect(() => {
    onPageRef.current = true;
    return () => {
      onPageRef.current = false;
      clearTimeout(waitingRef.current);
      waitingRef.current = null;
    };
  }, [key]);

  return () => {
    if (!onPageRef.current || waitingRef.current) return; // left already, or a second tap
    const goToFallback = () => leave(() => navigate(fallback, { replace: true }));
    if (!hasPagesBelow(key, steps)) {
      goToFallback();
      return;
    }
    waitingRef.current = true;
    leave(() => {
      waitingRef.current = setTimeout(goToFallback, STEP_TIMEOUT); // from the step itself: a slide may hold it up
      navigate(-steps);
    });
  };
}

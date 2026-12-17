import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const STEP_TIMEOUT = 500; // a step back that happens takes far less

// React Router numbers its history entries (`idx`, 0 = nothing of the app below); open layers
// (docs/adr/0006) have entries above their page. Other routers than the browser's have no `idx`.
const hasPageBelow = (key) => {
  const { idx, usr } = window.history.state || {};
  return idx == null ? key !== "default" : idx - (usr?.layer || 0) > 0;
};

/**
 * A page's back arrow: the same step as a swipe, or `fallback` if the page was opened with nothing below it.
 * Also `fallback` if the step doesn't happen: iOS can restore the app without its history, but with `idx`.
 */
export default function useGoBack(fallback = "/") {
  const navigate = useNavigate();
  const { key } = useLocation();
  const onPageRef = useRef(false);
  const waitingRef = useRef(null); // timer, from the step back until this page is left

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
    const goToFallback = () => navigate(fallback, { replace: true });
    if (!hasPageBelow(key)) {
      goToFallback();
      return;
    }
    waitingRef.current = setTimeout(goToFallback, STEP_TIMEOUT);
    navigate(-1);
  };
}

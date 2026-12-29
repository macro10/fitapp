// The one touch behaviour of every chart: press or drag (mouse: hover) holds the nearest point, letting go gives the
// chart's own caption back after a moment. Vertical swipes stay with the page, or with the sheet the chart is in.
//
//   const { held, touchProps } = useChartTouch((px, width) => nearestIndex(xs, px), JSON.stringify(data));
//   <ChartCaption held={held != null && "185 lb, Nov 28"}>Est. 1RM</ChartCaption>   (ui/chart-touch.jsx)
//   <div {...touchProps}>…the plot, and a <ChartMarker> at the held point…</div>
//
// `indexAt(px, width)`: the index of the point at `px` from the left edge of the element with `touchProps` (null = none).
// `dataId`: a string that changes with the data drawn; a held point is let go then, as its index may mean another one.
// `held`: that index, or null. The data can get shorter while a point is held: read it as `data[held]?.…`.
// The chart keeps its one-sentence name for screen readers; this adds no tab stop.
import { useEffect, useRef, useState } from "react";

export const RELEASE_MS = 900;

const STYLE = { touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" };

/** The index in `xs` closest to `px`; points without a position are skipped. */
export function nearestIndex(xs, px) {
  let best = null;
  xs.forEach((x, i) => {
    if (x != null && (best === null || Math.abs(x - px) < Math.abs(xs[best] - px))) best = i;
  });
  return best;
}

/** The chart itself gets the finger's next events, also when the pressed dot is redrawn or the finger lifts outside. */
function capture(e) {
  try {
    e.currentTarget.setPointerCapture?.(e.pointerId);
  } catch {
    // the pointer is already gone
  }
}

export function useChartTouch(indexAt, dataId) {
  const [held, setHeld] = useState(null);
  const [heldData, setHeldData] = useState(dataId);
  if (heldData !== dataId) {
    setHeldData(dataId);
    setHeld(null);
  }
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);

  const hold = (e) => {
    if (!e.isPrimary) return;
    clearTimeout(timer.current);
    const box = e.currentTarget.getBoundingClientRect();
    setHeld(indexAt(e.clientX - box.left, box.width));
  };
  const release = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHeld(null), RELEASE_MS);
  };

  const touchProps = {
    style: STYLE,
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      if (e.isPrimary && e.pointerType !== "mouse") capture(e);
      hold(e);
    },
    onPointerMove: (e) => {
      if (e.pointerType === "mouse" || e.buttons) hold(e);
    },
    onPointerUp: (e) => {
      if (e.isPrimary && e.pointerType !== "mouse") release(); // the mouse is still over the chart
    },
    onPointerLeave: (e) => {
      if (e.isPrimary) release();
    },
    onPointerCancel: () => {
      clearTimeout(timer.current);
      setHeld(null);
    },
  };
  return { held, touchProps };
}

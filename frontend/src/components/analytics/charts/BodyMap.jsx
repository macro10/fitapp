// The user's body figure, front and back, with each muscle group in its own color.
// The list under it says the same in words; on the map each muscle group is a button too (with `labels`).
import { useEffect, useRef } from "react";
import { BODY_FIGURES } from "./bodyFigures";

// The drawing is the left half; the right half is the same one mirrored. (No <use>: its ids would repeat on the page.)
function Mirrored({ children }) {
  return (
    <>
      {children}
      <g transform="translate(100 0) scale(-1 1)">{children}</g>
    </>
  );
}

export const HEAD_WIDTH = { female: 7.9, male: 8.6 }; // radius

const TOUCH_RADIUS = 22; // px: a 44px touch area around the thinnest muscle

/**
 * The muscle group at a point of the screen, or else the nearest one within reach: rings of growing size
 * around the point, so a direct hit always wins over a neighbor.
 */
function groupNear(area, x, y) {
  for (let radius = 0; radius <= TOUCH_RADIUS; radius += 2) {
    const points = radius ? 16 : 1;
    for (let i = 0; i < points; i++) {
      const angle = (2 * Math.PI * i) / points;
      const hit = document.elementFromPoint(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
      if (hit && area.contains(hit) && hit.hasAttribute("data-group")) return hit.getAttribute("data-group");
    }
  }
  return null;
}

/**
 * One side of a figure. `view`: front | back; `fills`: { [muscle group]: fill class }; `outlined`: a muscle group.
 * `labels`: { [muscle group]: accessible name } makes each group a button (Enter/Space: `onPick`); `skip`: groups
 * already a button on the other side, so each group is one stop for the keyboard and is read out once: here they
 * are hidden from both, but a tap on them counts all the same (`onClick`). Without labels it is decorative.
 */
export function BodyFigure({ gender, view, fills, outlined, className, labels, skip = [], onPick, onClick }) {
  const figure = BODY_FIGURES[gender];
  const key = (group) => (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onPick(group);
  };
  // A click on the button itself (screen reader, keyboard): that group, not the nearest muscle to the point.
  const click = (group) => (e) => {
    e.stopPropagation();
    onPick(group);
  };
  const button = (group) =>
    labels?.[group] && !skip.includes(group)
      ? { role: "button", tabIndex: 0, "aria-label": labels[group], onKeyDown: key(group), onClick: click(group), className: "outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" }
      : { "aria-hidden": labels ? "true" : undefined };
  // The tap aid wherever this view draws a named group, a skipped one too; otherwise a tap here would do nothing.
  const aid = onClick && Boolean(labels) && Object.keys(figure[view]).some((group) => labels[group]);
  return (
    <svg
      viewBox="0 0 100 218"
      {...(labels ? { role: "group", "aria-label": view === "front" ? "Front" : "Back" } : { "aria-hidden": "true" })}
      onClick={aid ? onClick : undefined}
      {...(aid ? { "data-tap-aid": "" } : {})}
      className={className}
    >
      <ellipse cx="50" cy="15" rx={HEAD_WIDTH[gender]} ry={figure.headRy} className="fill-muted" />
      <Mirrored>
        <path d={figure.silhouette} className="fill-muted" />
      </Mirrored>
      {Object.entries(figure[view]).map(([group, paths]) => (
        <g key={group} {...button(group)}>
          <Mirrored>
            {paths.map((d) => <path key={d} data-group={group} d={d} className={fills[group]} />)}
          </Mirrored>
        </g>
      ))}
      {outlined && (
        <Mirrored>
          {(figure[view][outlined] ?? []).map((d) => (
            <path key={d} data-outline={outlined} d={d} strokeWidth="1.5" strokeLinejoin="round" className="pointer-events-none fill-none stroke-foreground" />
          ))}
        </Mirrored>
      )}
    </svg>
  );
}

const SHEET_TOP = 0.25; // the share of the screen a muscle group's sheet leaves free
const TOP_MARGIN = 56; // px: clear of the phone's status bar

/** Scrolls so that the outlined muscles show above the sheet, with the figure's head too when both fit. */
function showOutlined(area) {
  const bottoms = [...area.querySelectorAll("[data-outline]")].map((path) => path.getBoundingClientRect().bottom);
  const top = Math.max(
    area.getBoundingClientRect().top - TOP_MARGIN,
    Math.max(...bottoms) + 8 - window.innerHeight * SHEET_TOP
  );
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.scrollingElement?.scrollBy?.({ top, behavior: calm ? "auto" : "smooth" });
}

/** `onPick(group)`: a tap on or near a muscle, or Enter/Space on one; `labels`: each group's accessible name. */
export default function BodyMap({ gender, fills, outlined, labels, onPick }) {
  const area = useRef(null);
  useEffect(() => {
    if (outlined) showOutlined(area.current);
  }, [outlined]);
  const pick = (e) => {
    const group = groupNear(e.currentTarget, e.clientX, e.clientY);
    if (group) onPick(group);
  };
  const figure = { gender, fills, outlined, labels, onPick, onClick: pick, className: "min-w-0 max-w-[136px] flex-1" };
  return (
    <div ref={area} className="flex cursor-pointer justify-center gap-2">
      <BodyFigure view="front" {...figure} />
      <BodyFigure view="back" {...figure} skip={Object.keys(BODY_FIGURES[gender].front)} />
    </div>
  );
}

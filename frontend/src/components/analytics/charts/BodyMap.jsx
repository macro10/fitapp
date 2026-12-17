// The user's body figure, front and back, with each muscle group in its own color.
// Decorative: the list under it says the same in words.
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

/** One side of a figure. `view`: front | back; `fills`: { [muscle group]: fill class }; `outlined`: a muscle group */
export function BodyFigure({ gender, view, fills, outlined, className }) {
  const figure = BODY_FIGURES[gender];
  return (
    <svg viewBox="0 0 100 218" aria-hidden="true" className={className}>
      <ellipse cx="50" cy="15" rx={HEAD_WIDTH[gender]} ry={figure.headRy} className="fill-muted" />
      <Mirrored>
        <path d={figure.silhouette} className="fill-muted" />
      </Mirrored>
      <Mirrored>
        {Object.entries(figure[view]).flatMap(([group, paths]) =>
          paths.map((d) => <path key={d} data-group={group} d={d} className={fills[group]} />)
        )}
      </Mirrored>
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

/** `onPick(group)`: a tap on or near a muscle, for pointers only: the list does the same for everyone. */
export default function BodyMap({ gender, fills, outlined, onPick }) {
  const area = useRef(null);
  useEffect(() => {
    if (outlined) showOutlined(area.current);
  }, [outlined]);
  const pick = (e) => {
    const group = groupNear(e.currentTarget, e.clientX, e.clientY);
    if (group) onPick(group);
  };
  const figure = { gender, fills, outlined, className: "min-w-0 max-w-[136px] flex-1" };
  return (
    <div ref={area} onClick={pick} className="flex cursor-pointer justify-center gap-2">
      <BodyFigure view="front" {...figure} />
      <BodyFigure view="back" {...figure} />
    </div>
  );
}

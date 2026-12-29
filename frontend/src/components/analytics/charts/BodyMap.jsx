// The user's body figure, front and back, with each muscle group in its own color.
// Decorative: the rows beside it say the same in words. `groupNear` finds the muscle for a tap.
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
export function groupNear(area, x, y) {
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

// The class shows where the browser does not know the color (an unknown fill would be black).
/** One side of a figure, decorative. `view`: front | back; `fills`: { [muscle group]: CSS color }. */
export function BodyFigure({ gender, view, fills, className }) {
  const figure = BODY_FIGURES[gender];
  return (
    <svg viewBox="0 0 100 218" aria-hidden="true" className={className}>
      <ellipse cx="50" cy="15" rx={HEAD_WIDTH[gender]} ry={figure.headRy} className="fill-muted" />
      <Mirrored>
        <path d={figure.silhouette} className="fill-muted" />
      </Mirrored>
      {Object.entries(figure[view]).map(([group, paths]) => (
        <Mirrored key={group}>
          {paths.map((d) => <path key={d} data-group={group} d={d} className="fill-muted-foreground/25" style={{ fill: fills[group] }} />)}
        </Mirrored>
      ))}
    </svg>
  );
}

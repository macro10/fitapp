// A small body figure, front and back, with the muscle groups one workout trained. Decorative: say the same in words beside it.
// Many show on one page, so all muscles of a color are one path.
import { memo } from "react";
import { HEAD_WIDTH } from "./BodyMap";
import { BODY_FIGURES } from "./bodyFigures";

const BACK_X = 88; // where the back view starts, next to the front
// The paths draw the left half of a figure; the right half is the same one mirrored.
const HALVES = [
  { view: "front" },
  { view: "front", transform: "translate(100 0) scale(-1 1)" },
  { view: "back", transform: `translate(${BACK_X} 0)` },
  { view: "back", transform: `translate(${BACK_X + 100} 0) scale(-1 1)` },
];
const FILLS = { rest: "fill-muted-foreground/25", secondary: "fill-primary/50", main: "fill-primary" };

/** `gender`: whose figure, always the viewer's own, nothing without one; `muscles`: { main: [muscle group], secondary: [muscle group] } */
function MiniBodyMap({ gender, muscles, className }) {
  const figure = BODY_FIGURES[gender];
  if (!figure) return null;
  const levelOf = (group) => ["main", "secondary"].find((level) => muscles[level].includes(group)) ?? "rest";
  const drawing = (view, level) =>
    Object.entries(figure[view]).filter(([group]) => levelOf(group) === level).flatMap(([, paths]) => paths).join(" ");

  return (
    <svg data-testid="body-map" viewBox="8 0 172 218" aria-hidden="true" className={className}>
      {[50, 50 + BACK_X].map((cx) => (
        <ellipse key={cx} cx={cx} cy="15" rx={HEAD_WIDTH[gender]} ry={figure.headRy} className="fill-muted" />
      ))}
      {HALVES.map(({ transform }, i) => (
        <path key={i} d={figure.silhouette} transform={transform} className="fill-muted" />
      ))}
      {HALVES.flatMap(({ view, transform }, i) =>
        Object.keys(FILLS).map((level) => {
          const d = drawing(view, level);
          return d && <path key={`${i}-${level}`} data-level={level} d={d} transform={transform} className={FILLS[level]} />;
        })
      )}
    </svg>
  );
}

export default memo(MiniBodyMap);

// Front and back of a body with each muscle group in its own color. Decorative: the list beside it says the same in words.

// [x, y, width, height, rx], on a 100 x 210 body
const SHOULDERS = [[13, 32, 18, 16, 8], [69, 32, 18, 16, 8]];
const ARMS = [[9, 50, 13, 34, 6.5], [78, 50, 13, 34, 6.5], [6, 87, 11, 32, 5.5], [83, 87, 11, 32, 5.5]];
const LEGS = [[29, 116, 19, 46, 9], [52, 116, 19, 46, 9], [31, 166, 14, 38, 7], [55, 166, 14, 38, 7]];
const CHEST = [[33, 33, 16, 23, 6], [51, 33, 16, 23, 6]];
const CORE = [60, 77, 94].flatMap((y) => [[36, y, 13, 14, 4], [51, y, 13, 14, 4]]);
const LOWER_BACK = [[35, 85, 30, 26, 8]];
const UPPER_BACK = "M34 33h32l2 14-4 35H36l-4-35z"; // clear of the shoulders: see-through fills would show an overlap

function Muscles({ group, shapes, fills }) {
  return shapes.map(([x, y, width, height, rx]) => (
    <rect key={`${x} ${y}`} data-group={group} x={x} y={y} width={width} height={height} rx={rx} className={fills[group]} />
  ));
}

function Body({ fills, children }) {
  return (
    <svg viewBox="0 0 100 210" className="w-[68px]">
      <circle cx="50" cy="15" r="12" className="fill-muted" />
      <Muscles group="shoulders" shapes={SHOULDERS} fills={fills} />
      <Muscles group="arms" shapes={ARMS} fills={fills} />
      <Muscles group="legs" shapes={LEGS} fills={fills} />
      {children}
    </svg>
  );
}

/** `fills`: { [muscle group]: fill class } */
export default function BodyMap({ fills }) {
  return (
    <div aria-hidden="true" className="flex shrink-0 gap-0.5">
      <Body fills={fills}>
        <Muscles group="chest" shapes={CHEST} fills={fills} />
        <Muscles group="core" shapes={CORE} fills={fills} />
      </Body>
      <Body fills={fills}>
        <path data-group="back" d={UPPER_BACK} className={fills.back} />
        <Muscles group="back" shapes={LOWER_BACK} fills={fills} />
      </Body>
    </div>
  );
}

// The user's body figure, one side at a time, turning around to show the other. Only for the eye and the finger:
// the rows beside it say and do the same for the keyboard and screen readers.
import { cn } from "../../../lib/utils";
import { BodyFigure, groupNear } from "./BodyMap";

const SIDES = [["front", "Front"], ["back", "Back"]];
const FACE = "absolute inset-0 h-full w-full [-webkit-backface-visibility:hidden] [backface-visibility:hidden]";

/** `side`: front | back; `fills`: { [muscle group]: CSS color }; `onPick(group)`: a tap on or near a muscle. */
export default function FlipBodyMap({ gender, side, fills, onPick, onSide }) {
  const pick = (e) => {
    const group = groupNear(e.currentTarget, e.clientX, e.clientY);
    if (group) onPick(group);
  };
  return (
    <div>
      <div aria-hidden="true" data-tap-aid="" data-testid="body-map" onClick={pick} className="h-[288px] cursor-pointer touch-manipulation [perspective:1000px]">
        <div
          className={cn(
            "relative h-full transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none",
            side === "back" && "[transform:rotateY(180deg)]"
          )}
        >
          <BodyFigure gender={gender} view="front" fills={fills} className={cn(FACE, side !== "front" && "pointer-events-none")} />
          <BodyFigure gender={gender} view="back" fills={fills} className={cn(FACE, "[transform:rotateY(180deg)]", side !== "back" && "pointer-events-none")} />
        </div>
      </div>
      <div role="group" aria-label="Body side" className="flex flex-wrap justify-center">
        {SIDES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={side === value}
            onClick={() => onSide(value)}
            className="group flex min-h-[44px] min-w-[56px] items-center justify-center rounded-full text-[13px] font-semibold text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-foreground"
          >
            <span className="rounded-full px-3 py-1 group-aria-pressed:bg-muted">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

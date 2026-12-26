// The right side of a lift row on the own workout view (session-glance 03): the lift's trend line over its last
// sessions and one chip for the change against last time. Decorative: the row's link name says the same in words
// (utils/sessionGlance.js liftRowLabel). Without a lift (glance loading, failed, no match) the same box stays
// empty, so a row has its final size before the glance answers.
import { CHIP_ROOM, chipIsUp, chipText, trendPoints } from "../../utils/sessionGlance";

const WIDTH = 72;
const HEIGHT = 26;
// At 320 px with 200% text the chip stops growing, like the lift names.
const CHIP = "rounded-full px-2 py-0.5 text-[length:min(0.75rem,3.75vw)] font-semibold leading-4 tabular-nums whitespace-nowrap";

export default function LiftTrend({ lift, unit }) {
  const text = chipText(lift?.change, unit);
  const up = chipIsUp(lift?.change, unit);
  const points = trendPoints(lift?.series, { width: WIDTH, height: HEIGHT });
  const last = points[points.length - 1];
  return (
    <div className="flex w-[78px] shrink-0 flex-col items-end gap-1" data-testid="lift-viz" aria-hidden="true">
      {last ? (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className={`h-[26px] w-[72px] ${up ? "text-primary" : "text-muted-foreground"}`}
          data-testid="lift-trend"
          focusable="false"
        >
          {points.length > 1 && (
            <polyline
              points={points.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <circle cx={last.x} cy={last.y} r="3.5" fill="currentColor" />
        </svg>
      ) : (
        <div className="h-[26px] w-[72px]" />
      )}
      {text ? (
        <span className={`${CHIP} ${up ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`} data-testid="lift-chip">{text}</span>
      ) : (
        // the room is drawn by CSS, so the row's text stays the lift alone
        <span className={`${CHIP} invisible before:content-[attr(data-room)]`} data-room={CHIP_ROOM} />
      )}
    </div>
  );
}

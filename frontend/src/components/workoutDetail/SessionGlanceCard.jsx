// The Session Glance: the summary card on top of the workout view (/workouts/:id). Three read-only pictures:
// volume against the last session of the same kind (bars), how each lift went (marks) and the week of each
// trained area against its Set Goal (rings, links to the Area pages). All words come from utils/sessionGlance.js.
// The skeleton is the same card drawn from a placeholder glance with its content hidden, so both have one height
// at every width and text size. Every width in here is rem-based or fixed: no box depends on the answer's words.
import { ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { formatVolumeFull } from "../../utils/weight";
import {
  SINGLE_RING_CAPTION, areaName, barHeights, barsLabel, captionRoom, changeIsUp, changeText, ghostGlance, liftMarks,
  liftsCaption, markIsUp, marksLabel, ringAreas, ringFraction, ringLabel, ringNumber, goalCaption, volumeCaption,
} from "../../utils/sessionGlance";
import { ringTextClass } from "../../utils/ringText";
import { SurfaceLink, pressClass } from "../ui/link-card";

const BARS = { width: 150, height: 64, bar: 18, gap: 8 };
const RING_R = 18;
const RING_LENGTH = 2 * Math.PI * RING_R;
const MARK_PATHS = {
  up: "M13 18V8M9 12l4-4 4 4",
  best: "M13 18V8M9 12l4-4 4 4",
  lower: "M13 8v10M9 14l4 4 4-4",
  new: "M13 9v8M9 13h8",
  same: "M9 13h8",
};

/** Placeholder words take their room without being text in the page (nothing to read or find while loading). */
const Words = ({ ghost, children }) => (ghost ? <span data-ghost={children} className="after:content-[attr(data-ghost)]" /> : children);

/** One part of the card; as a ghost its content keeps its room unseen under a quiet block. */
function Cell({ ghost, className, children }) {
  return (
    <div className={cn("relative min-w-0", ghost && "[&>*]:invisible", className)}>
      {children}
      {ghost && <span className="absolute inset-4 !visible animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />}
    </div>
  );
}

/** Top row, then lifts and rings side by side; the two wrap under each other when the text is too large for halves. */
function Frame({ areaCount, ghost, top, left, right, ...rest }) {
  const wide = areaCount > 2; // three rings need the whole width on a phone
  return (
    <section className="rounded-xl border bg-card text-card-foreground" {...rest}>
      <Cell ghost={ghost} className="flex flex-wrap items-end gap-3 p-4">{top}</Cell>
      <div className="overflow-hidden border-t">
        <div className="-ml-px -mt-px flex flex-wrap">
          <Cell ghost={ghost} className="flex flex-[1_1_8rem] flex-col justify-center gap-2 border-l border-t p-4">{left}</Cell>
          <Cell ghost={ghost} className={cn("flex items-center border-l border-t p-2", areaCount === 2 && "px-1", wide ? "basis-full sm:flex-[1_1_8rem]" : "flex-[1_1_8rem]")}>
            {right}
          </Cell>
        </div>
      </div>
    </section>
  );
}

function VolumeBars({ areas, volume }) {
  const heights = barHeights(volume);
  const { width, height, bar, gap } = BARS;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMaxYMax meet"
      className="h-16 min-w-0 max-w-[150px] flex-[4_1_5rem]"
      role="img"
      aria-label={barsLabel(areas, volume)}
    >
      {heights.map((share, index) => {
        const fromRight = heights.length - 1 - index;
        const barHeight = Math.max(2, share * height);
        return (
          <rect
            key={index}
            x={width - bar - fromRight * (bar + gap)}
            y={height - barHeight}
            width={bar}
            height={barHeight}
            rx="4"
            className={fromRight === 0 ? "fill-primary" : "fill-primary/30"}
          />
        );
      })}
    </svg>
  );
}

function Mark({ kind }) {
  const up = markIsUp(kind);
  return (
    <svg
      viewBox="0 0 26 26"
      data-mark={kind}
      className={cn("h-[26px] w-[26px] shrink-0", up ? "text-primary-foreground" : "text-muted-foreground")}
    >
      <circle cx="13" cy="13" r="12" strokeWidth="1.5" className={up ? "fill-primary stroke-primary" : "fill-none stroke-border"} />
      <path d={MARK_PATHS[kind] || MARK_PATHS.same} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Ring({ area }) {
  const filled = ringFraction(area) * RING_LENGTH;
  return (
    <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center">
      <svg viewBox="0 0 44 44" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="22" cy="22" r={RING_R} fill="none" strokeWidth="5" className="stroke-muted" />
        {filled > 0 && (
          <circle
            cx="22" cy="22" r={RING_R} fill="none" strokeWidth="5" strokeLinecap="round"
            strokeDasharray={`${filled} ${RING_LENGTH}`}
            className="stroke-primary"
          />
        )}
      </svg>
      <span className={cn("relative font-semibold leading-none tabular-nums", ringTextClass(ringNumber(area), "text-[13px]"))}>{ringNumber(area)}</span>
    </span>
  );
}

/** The ring's name: the link that makes its whole surface tappable (a plain placeholder in the skeleton). */
function RingName({ area, ghost, className, children }) {
  const look = cn("text-[13px] font-semibold leading-tight text-foreground", className);
  if (ghost) return <span className={look}><Words ghost>{children}</Words></span>;
  return (
    <SurfaceLink to={`/areas/${area.muscle_group}`} aria-label={ringLabel(area)} className={cn(look, "after:rounded-lg")}>
      {children}
    </SurfaceLink>
  );
}

const ringSurface = cn("relative min-h-[44px] min-w-0 rounded-lg p-2", pressClass);

function AreaRings({ areas, ghost }) {
  const rings = ringAreas(areas);
  if (rings.length === 1) {
    const [area] = rings;
    // Ring and words sit side by side while the words have 4rem; narrower, the words go under the ring.
    return (
      <div className={cn(ringSurface, "flex w-full flex-wrap items-center gap-x-3 gap-y-1 pr-7")}>
        <Ring area={area} />
        <span className="min-w-0 flex-[1_1_4rem]">
          <RingName area={area} ghost={ghost} className="block">{SINGLE_RING_CAPTION}</RingName>
          <span className="block text-xs text-muted-foreground"><Words ghost={ghost}>{goalCaption(area)}</Words></span>
        </span>
        <ChevronRight className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }
  // min-w-min: a ring is never narrower than its name, so the name stays whole; rings that do not fit go under each other.
  return (
    <ul className="flex w-full flex-wrap">
      {rings.map((area) => (
        <li key={area.muscle_group} className={cn(ringSurface, "flex min-w-min flex-[1_1_3.5rem] flex-col items-center gap-1 text-center", rings.length === 2 ? "px-0" : "px-1")}>
          <Ring area={area} />
          <RingName area={area} ghost={ghost} className="max-w-full">{areaName(area.muscle_group)}</RingName>
          <span className="max-w-full text-xs leading-tight text-muted-foreground"><Words ghost={ghost}>{goalCaption(area)}</Words></span>
        </li>
      ))}
    </ul>
  );
}

function Glance({ glance, ghost = false, ...rest }) {
  const unit = useWeightUnit();
  const { areas, volume, lifts } = glance;
  const change = changeText(volume);
  const total = formatVolumeFull(volume.total || 0, unit);
  const { marks, more } = liftMarks(lifts);
  const volumeLine = "text-[15px] font-semibold tabular-nums whitespace-nowrap";
  return (
    <Frame
      areaCount={ringAreas(areas).length}
      ghost={ghost}
      {...rest}
      top={
        <>
          <div className="min-w-0 flex-[1_1_8rem]">
            {/* without a change the volume is the headline; its own line keeps its room, so the row never changes height */}
            {!change && <p className={cn(volumeLine, "invisible mb-1.5")} aria-hidden="true">&nbsp;</p>}
            <p
              data-testid={ghost ? undefined : "glance-headline"}
              className={cn(
                "flex h-[2.125rem] items-end whitespace-nowrap font-bold leading-none tabular-nums",
                change ? "text-[2.125rem]" : "text-[1.5rem]",
                change && changeIsUp(volume) && "text-primary"
              )}
            >
              <Words ghost={ghost}>{change || total}</Words>
            </p>
            {change && <p className={cn(volumeLine, "mt-1.5")} data-testid={ghost ? undefined : "glance-volume"}><Words ghost={ghost}>{total}</Words></p>}
            {/* the caption always takes the room of its longest wording (data-room, unseen) */}
            <p
              data-room={captionRoom(areas)}
              className="mt-0.5 grid text-xs text-muted-foreground after:invisible after:col-start-1 after:row-start-1 after:content-[attr(data-room)]"
            >
              <span className="col-start-1 row-start-1">{!ghost && volumeCaption(areas, volume)}</span>
            </p>
          </div>
          {ghost ? <span className="h-16 min-w-0 max-w-[150px] flex-[4_1_5rem]" /> : <VolumeBars areas={areas} volume={volume} />}
        </>
      }
      left={
        <>
          <div
            className="flex flex-wrap items-center gap-1"
            role={ghost ? undefined : "img"}
            aria-label={ghost ? undefined : marksLabel(lifts)}
            data-testid={ghost ? undefined : "glance-marks"}
          >
            {marks.map((kind, index) => (ghost ? <span key={index} className="h-[26px] w-[26px] shrink-0" /> : <Mark key={index} kind={kind} />))}
            {more > 0 && <span className="pl-0.5 text-xs font-medium text-muted-foreground"><Words ghost={ghost}>{`+${more}`}</Words></span>}
          </div>
          <p className="text-xs text-muted-foreground" aria-hidden="true"><Words ghost={ghost}>{liftsCaption(lifts)}</Words></p>
        </>
      }
      right={<AreaRings areas={areas} ghost={ghost} />}
    />
  );
}

export const SessionGlanceCard = ({ glance }) => <Glance glance={glance} aria-label="Summary" data-testid="session-glance" />;

/** The card's place while its answer loads: `areas` (the workout's trained areas) and `liftCount` give it its shape. */
export function SessionGlanceSkeleton({ areas = [], liftCount = 1 }) {
  return <Glance ghost glance={ghostGlance(areas, liftCount)} role="status" aria-label="Loading summary" data-testid="glance-skeleton" />;
}

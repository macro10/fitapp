// Body silhouette filled from the feet up to a Body Weight Share (10..100%), in the primary green.
// The figure is two stacked copies: a muted base and a primary copy in a bottom-anchored,
// height-animated clip, so value changes glide. Decorative: callers state the % in text.
import { cn } from "../../lib/utils";

const VIEW_W = 48;
const VIEW_H = 96;

function Silhouette({ className }) {
  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className={cn("absolute bottom-0 left-0 h-full w-full", className)}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="24" cy="9" r="7.5" />
      <rect x="15" y="18.5" width="18" height="31" rx="6" />
      <rect x="8.5" y="19.5" width="5.5" height="30" rx="2.75" />
      <rect x="34" y="19.5" width="5.5" height="30" rx="2.75" />
      <rect x="15.5" y="45" width="8" height="51" rx="4" />
      <rect x="24.5" y="45" width="8" height="51" rx="4" />
    </svg>
  );
}

/** `share` 0..100; `height` in px (width follows the 1:2 figure). */
export function BodyShareFigure({ share, height = 96, className }) {
  const pct = Math.max(0, Math.min(100, Number(share) || 0));
  return (
    <div
      aria-hidden="true"
      data-testid="body-share-figure"
      data-share={pct}
      className={cn("relative shrink-0", className)}
      style={{ height, width: (height * VIEW_W) / VIEW_H }}
    >
      <Silhouette className="text-muted-foreground/25" />
      <div
        data-testid="body-share-fill"
        className="absolute inset-x-0 bottom-0 overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none"
        style={{ height: `${pct}%` }}
      >
        <div className="absolute inset-x-0 bottom-0" style={{ height }}>
          <Silhouette className="text-primary" />
        </div>
      </div>
    </div>
  );
}

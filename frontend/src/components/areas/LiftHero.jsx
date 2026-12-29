// The Area page's hero: one lift, its best set now, what it was, and its line. Every part has a fixed height, so
// another lift or period never moves what is under it.
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { chartOf, heroOf } from "../../utils/areaLifts";
import { TrendChart } from "../ui/trend-chart";

const HEIGHT = 232;
// The caption's room: one line, or two where text is large for the width, so its legend always shows. It depends on the
// chart's width in rem alone (never on the lift or a held point), so the plot stays where it is.
const CAPTION_ROOM = "h-4 leading-4 [@container(max-width:17.5rem)]:h-[min(2rem,10vw)] [@container(max-width:17.5rem)]:leading-[min(1rem,5vw)]";

function LiftChart({ lift, period, unit }) {
  const chart = chartOf(lift, period, unit);
  if (!chart) {
    return (
      <p style={{ height: HEIGHT }} className="flex items-center justify-center px-6 text-center text-sm text-muted-foreground">
        {lift.status === "new" ? "The line starts after 3 sessions." : "Not done in the last 8 weeks."}
      </p>
    );
  }
  const caption = (
    <span data-part="lift-caption" className={cn("flex flex-wrap items-center gap-x-3 overflow-hidden whitespace-nowrap", CAPTION_ROOM)}>
      <span>{chart.unit}</span>
      {chart.records > 0 && (
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" />new record</span>
      )}
    </span>
  );
  return (
    <TrendChart sessions recordDots data={chart.data} label={lift.name} unit={caption} formatValue={String}
      captionClassName={cn("text-[length:min(0.75rem,3.5vw)]", CAPTION_ROOM)}
      summary={chart.summary} height={HEIGHT} className="border-0 bg-transparent px-0 [container-type:inline-size]" />
  );
}

/** `name`: the short name the list shows. */
export function LiftHero({ lift, name, period }) {
  const unit = useWeightUnit();
  const { best, line, up } = heroOf(lift, period, unit);
  return (
    <section aria-labelledby="area-hero-title">
      <div aria-live="polite">
        <h2 id="area-hero-title" className="truncate text-[length:min(1.0625rem,5.5vw)] font-semibold leading-snug">{name}</h2>
        {/* one line at any text size: capped by the viewport */}
        <p className="mt-1 whitespace-nowrap text-[length:min(2.375rem,8.5vw)] font-bold leading-tight tracking-tight tabular-nums">{best}</p>
        <p className={cn("mt-1 h-[2.75em] text-[length:min(0.9375rem,5vw)] leading-snug tabular-nums", up ? "text-foreground" : "text-muted-foreground")}>{line}</p>
      </div>
      <LiftChart lift={{ ...lift, name }} period={period} unit={unit} />
    </section>
  );
}

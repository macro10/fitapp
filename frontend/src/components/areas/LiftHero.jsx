// The Area page's hero: one lift, its best set now, what it was, and its line. Every part has a fixed height, so
// another lift or period never moves what is under it.
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { chartOf, heroOf } from "../../utils/areaLifts";
import { TrendChart } from "../ui/trend-chart";

const HEIGHT = 232;

function LiftChart({ lift, period, unit }) {
  const chart = chartOf(lift, period, unit);
  if (!chart) {
    return (
      <p style={{ height: HEIGHT }} className="flex items-center justify-center px-6 text-center text-sm text-muted-foreground">
        {lift.status === "new" ? "The line starts after 3 sessions." : "Not done in the last 8 weeks."}
      </p>
    );
  }
  // one line high: a legend without room wraps out of sight as a whole
  const caption = (
    <span data-part="lift-caption" className="flex h-4 flex-wrap items-center gap-x-3 overflow-hidden whitespace-nowrap">
      <span>{chart.unit}</span>
      {chart.records > 0 && (
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" />new record</span>
      )}
    </span>
  );
  return (
    <TrendChart sessions recordDots data={chart.data} label={lift.name} unit={caption} formatValue={String}
      // one line at any text size, so the plot stays where it is
      captionClassName="h-4 text-[length:min(0.75rem,3.5vw)] leading-4"
      summary={chart.summary} height={HEIGHT} className="border-0 bg-transparent px-0" />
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

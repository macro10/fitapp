// "Weekly sets" on the Area page: the last 12 weeks of 7 days as bars, green when the week met the Set Goal, with the
// goal as a dashed line. Off = no goal: neutral bars only. Press or drag along it (hooks/useChartTouch.js): that week's
// sets and dates take the place of the text beside the title.
import { useChartTouch } from "../../hooks/useChartTouch";
import { cn } from "../../lib/utils";
import { formatShortDate } from "../../utils/formatDate";
import { barHeights, heldWeekText, isMet, weekAt, weeklySetsStatus, weeklySetsSummary } from "../../utils/weeklySets";
import { ChartCaption } from "../ui/chart-touch";

const HEIGHT = 132; // px of the plot
const SMALL = "text-[length:min(0.8125rem,4vw)] text-muted-foreground";

function Bars({ group, weeklySets, held, touchProps }) {
  const { goal, weeks } = weeklySets;
  const heights = barHeights(weeks, goal, HEIGHT);
  return (
    <div role="img" aria-label={weeklySetsSummary(group, weeklySets)} className="flex select-none gap-2 rounded-3xl bg-card p-4">
      <div className="min-w-0 flex-1">
        <div data-testid="weekly-sets-plot" {...touchProps} className="relative flex items-end gap-1 sm:gap-1.5"
          style={{ ...touchProps.style, height: HEIGHT }}>
          {weeks.map((week, i) => {
            const met = isMet(week, goal);
            return (
              <span key={week.starts_on} data-testid="week-bar" data-state={met ? "met" : "under"}
                className={cn("min-w-0 flex-1 rounded-[4px]", met ? "bg-primary" : "bg-muted-foreground/50",
                  weeks[held] && i !== held && "opacity-40")}
                style={{ height: heights.bars[i] }} />
            );
          })}
          {goal != null && (
            <span data-testid="goal-line" className="absolute inset-x-0 translate-y-1/2 border-t border-dashed border-foreground"
              style={{ bottom: heights.goal }} />
          )}
        </div>
        <div className={cn("mt-2.5 flex justify-between gap-2 whitespace-nowrap", SMALL, "leading-tight")}>
          <span>{formatShortDate(weeks[0].starts_on)}</span>
          <span>Today</span>
        </div>
      </div>
      {goal != null && (
        // in the row, not over it: the bars get the width it leaves at any text size
        <div className="flex shrink-0 items-end" style={{ height: HEIGHT }}>
          <span className={cn("translate-y-1/2 whitespace-nowrap", SMALL, "leading-none")} style={{ marginBottom: heights.goal }}>Goal {goal}</span>
        </div>
      )}
    </div>
  );
}

export function WeeklySets({ group, weeklySets }) {
  const { weeks } = weeklySets;
  const { held, touchProps } = useChartTouch((px, width) => weekAt(px, width, weeks.length), JSON.stringify(weeklySets));
  const empty = weeks.every((week) => !week.sets);
  return (
    <section aria-labelledby="area-weekly-sets-title">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="area-weekly-sets-title" className="text-xl font-semibold tracking-tight">Weekly sets</h2>
        {!empty && (
          // Its basis is the room a held week needs: with less beside the title it is a line of its own, held or not.
          <ChartCaption held={weeks[held] && heldWeekText(weeks[held])}
            className={cn("shrink grow basis-[12rem] whitespace-nowrap", SMALL,
              "leading-4 [@media(min-width:22.5em)]:text-right [@media(min-width:22.5em)]:[&>p]:justify-end")}>
            {weeklySetsStatus(weeklySets)}
          </ChartCaption>
        )}
      </div>
      {empty
        ? <p className="rounded-3xl bg-card p-4 text-[length:min(0.9375rem,5.25vw)] text-muted-foreground">No sets in the last {weeks.length} weeks</p>
        : <Bars group={group} weeklySets={weeklySets} held={held} touchProps={touchProps} />}
    </section>
  );
}

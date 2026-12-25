import { useEffect, useRef } from "react";
import { StatDetailSheet } from "../../ui/stat-detail-sheet";
import { LinkRow } from "../../ui/link-card";
import { Card } from "../../ui/card";
import { cn } from "../../../lib/utils";
import { consistencySentence, markBreak } from "../../../utils/consistency";
import { useConsistencyWeeks } from "../../../hooks/useConsistencyWeeks";
import { consistencyStat } from "../../../utils/statDetail";
import { useSheetState } from "../../../contexts/NavigationContext";
import { breakText, goalWeekDays, heroWords, pendingText } from "../../../utils/habitGoal";
import { Button } from "../../ui/button";
import { ProgressRing } from "../../ui/progress-ring";
import { WeekDays } from "../../ui/week-days";

function Ring({ done, target }) {
  return (
    <div role="img" aria-label={`${done} of ${target} days this week`} className="relative h-[92px] w-[92px] shrink-0">
      <ProgressRing done={done} target={target} className="h-full w-full" />
      <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums" aria-hidden="true">
        <span className="text-2xl font-bold leading-7 tracking-tight">{done}</span>
        <span className="text-xs leading-4 text-muted-foreground">of {target}</span>
      </div>
    </div>
  );
}

const STRIP_WEEKS = 12;

/** The last 12 weeks as small bars (decorative: the sentence beside it and the sheet say it in words).
 * Hidden when the row is too narrow for it and the sentence (narrow screen, large text). */
function WeekStrip({ weeks }) {
  const shown = weeks.slice(-STRIP_WEEKS);
  const top = Math.max(1, ...shown.map((w) => w.dayCount));
  return (
    <div aria-hidden="true" data-testid="week-strip" className="flex h-7 w-[70px] shrink-0 items-end gap-[2px] [@container_(max-width:14rem)]:hidden">
      {Array.from({ length: STRIP_WEEKS }, (_, i) => {
        const count = shown[i - (STRIP_WEEKS - shown.length)]?.dayCount || 0;
        return (
          <span
            key={i}
            className={cn("flex-1 rounded-[1px]", count ? "bg-primary" : "bg-muted")}
            style={{ height: count ? `${Math.max(20, (count / top) * 100)}%` : "2px" }}
          />
        );
      })}
    </div>
  );
}

/** This week against the Habit Goal. */
export default function HabitGoalWeek({ goal, today, changes = 0, onEdit }) {
  const days = goalWeekDays(goal, today);
  const { title, line } = heroWords(goal, days);
  const onBreak = goal.week.status === "break";
  const notes = [pendingText(goal.pending), goal.break && !onBreak && breakText(goal.break, today)].filter(Boolean);
  const [open, setOpen] = useSheetState("stat:consistency");
  const { data: weeks, status, error, reload } = useConsistencyWeeks({ refreshOnVisible: true });
  useEffect(() => { if (changes) reload(); }, [changes, reload]); // quietly: the row stays while it loads
  const sentence = consistencySentence(markBreak(weeks || [], goal.break));
  // the row's room is kept while the weeks load; with nothing to say there is no row
  const waiting = !weeks && status === "loading";
  const failed = !weeks && status === "error";
  const hasRow = Boolean(sentence) || waiting || failed;
  const rowRef = useRef(null);
  // Retry leaves the row while it asks: focus goes to what the row shows next, unless the user moved on
  const retry = async () => {
    await reload();
    if (document.activeElement === document.body) rowRef.current?.querySelector("a, button")?.focus();
  };
  return (
    <>
      <Card className={cn("flex flex-col gap-4 rounded-2xl p-5", hasRow && "pb-2")}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Weekly goal</h2>
          <Button
            type="button" variant="link" aria-label="Edit weekly goal" onClick={onEdit}
            className="-my-2.5 -mr-3 h-11 min-w-[44px] px-3 text-[15px] font-semibold"
          >
            Edit
          </Button>
        </div>
        {/* the words wrap between words, and drop under the ring when there is no room beside it (narrow screen, large text) */}
        <div className="flex flex-wrap items-center gap-x-[18px] gap-y-3 max-[340px]:gap-x-3">
          <Ring done={goal.week.done} target={goal.days_per_week} />
          <div className="min-w-[min(100%,7.5rem)] flex-1">
            {title && <p className="text-[length:min(24px,6.5vw)] font-bold leading-[30px] tracking-tight">{title}</p>}
            <p className={`text-[length:min(15px,4.2vw)] leading-[21px] text-muted-foreground ${title ? "mt-1" : ""}`}>{line}</p>
          </div>
        </div>
        <WeekDays days={days} label="Days trained this week" />
        {notes.map((note) => <p key={note} className="text-[13px] leading-[18px] text-muted-foreground">{note}</p>)}
        {hasRow && (
          <div ref={rowRef} className="border-t pt-1 [container-type:inline-size]">
            {sentence ? (
              <LinkRow
                className="-mx-2 min-h-[52px] rounded-md px-2"
                linkClassName="text-[15px] font-normal leading-[21px]"
                onOpen={() => setOpen(true)}
                leading={<WeekStrip weeks={weeks} />}
                title={sentence}
              />
            ) : failed ? (
              <div className="flex min-h-[52px] items-center justify-between gap-3">
                <p className="text-[15px] leading-[21px] text-muted-foreground">{"Couldn't load your weeks"}</p>
                <Button
                  type="button" variant="link" onClick={retry}
                  className="-mr-3 h-11 min-h-[44px] min-w-[44px] px-3 text-[15px] font-semibold"
                >
                  Retry
                </Button>
              </div>
            ) : (
              <div aria-hidden="true" className="min-h-[52px]" />
            )}
          </div>
        )}
      </Card>
      <StatDetailSheet
        open={open}
        onOpenChange={setOpen}
        // without the weeks there is no verdict yet: the sheet waits, or says it couldn't load them (Retry)
        {...(weeks
          ? consistencyStat(weeks, goal, { onEdit: (e) => { setOpen(false); onEdit(e); } })
          : { title: "Consistency", itemsLabel: "Consistency" })}
        loading={!weeks && status === "loading"}
        error={!weeks && status === "error" ? error || true : null}
        onRetry={reload}
      />
    </>
  );
}

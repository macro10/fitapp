import { StatDetailSheet } from "../../ui/stat-detail-sheet";
import { LinkCard } from "../../ui/link-card";
import { useConsistencyWeeks } from "./ConsistencyCard";
import { weeklyGoalStat } from "../../../utils/statDetail";
import { useSheetState } from "../../../contexts/NavigationContext";
import { breakText, goalWeekDays, pendingText, streakFacts, weekWords } from "../../../utils/habitGoal";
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

/** Streak and recent weeks; nothing while there is nothing to show. */
function StreakRow({ streak }) {
  const facts = streakFacts(streak);
  if (facts.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-4 border-t pt-4">
      {facts.map(({ value, label }) => (
        <div key={label} className="flex min-w-0 flex-col-reverse justify-end">
          <dt className="text-[13px] leading-[18px] text-muted-foreground">{label}</dt>
          <dd className="text-xl font-semibold leading-[26px] tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** This week against the Habit Goal. */
export default function HabitGoalWeek({ goal, today, onEdit }) {
  const days = goalWeekDays(goal, today);
  const { title, line } = weekWords(goal, days);
  const onBreak = goal.week.status === "break";
  const notes = [pendingText(goal.pending), goal.break && !onBreak && breakText(goal.break, today)].filter(Boolean);
  // the Streak's Stat Detail sheet; its weeks are Consistency's (fetched once it opens)
  const [open, setOpen] = useSheetState("stat:weekly-goal");
  const { data: weeks, status, reload } = useConsistencyWeeks({ when: open });
  const edit = (
    <Button
      type="button" variant="link" aria-label="Edit weekly goal" onClick={onEdit}
      className="-my-2.5 -mr-1 h-11 min-w-[44px] px-3 text-[15px] font-semibold"
    >
      Edit
    </Button>
  );
  return (
    <>
    <LinkCard
      // very narrow (200% zoom): no chevron, and Edit drops under the title instead of breaking its words
      className="p-5 max-[300px]:[&>div:first-child]:flex-wrap max-[300px]:[&>div:first-child>div:first-child]:min-w-[64px] max-[300px]:[&_[data-chevron]]:hidden"
      title={<span className="text-[17px] leading-6">Weekly goal</span>}
      onOpen={() => setOpen(true)}
      actions={edit}
      below={(
      <div className="mt-4 flex flex-col gap-4">
      {/* headline and line never wrap: they shrink with a narrow screen, and drop under the ring on a very narrow one */}
      <div className="flex items-center gap-[18px] max-[340px]:gap-3 max-[300px]:flex-wrap">
        <Ring done={goal.week.done} target={goal.days_per_week} />
        <div className="min-w-0 flex-1">
          {title && <p className="whitespace-nowrap text-[length:min(24px,6.5vw)] font-bold leading-[30px] tracking-tight">{title}</p>}
          <p className={`whitespace-nowrap text-[length:min(15px,4.2vw)] leading-[21px] text-muted-foreground ${title ? "mt-1" : ""}`}>{line}</p>
        </div>
      </div>
      <WeekDays days={days} label="Days trained this week" />
      {notes.map((note) => <p key={note} className="text-[13px] leading-[18px] text-muted-foreground">{note}</p>)}
      <StreakRow streak={goal.streak} />
      </div>
      )}
    />
    <StatDetailSheet
      open={open}
      onOpenChange={setOpen}
      {...weeklyGoalStat(goal, weeks || [])}
      loading={open && !weeks && status !== "error"}
      error={open && !weeks && status === "error"}
      onRetry={reload}
    />
    </>
  );
}

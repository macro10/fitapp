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
    <div role="img" aria-label={`${done} of ${target} days this week`} className="relative h-[104px] w-[104px] shrink-0">
      <ProgressRing done={done} target={target} className="h-full w-full" />
      <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums" aria-hidden="true">
        <span className="text-3xl font-bold leading-8 tracking-tight">{done}</span>
        <span className="text-[13px] leading-4 text-muted-foreground">of {target}</span>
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
      className="items-start p-5"
      title={<span className="text-[17px] leading-6">Weekly goal</span>}
      onOpen={() => setOpen(true)}
      actions={edit}
    >
      <div className="mt-4 flex flex-col gap-4">
      <div className="flex items-center gap-5">
        <Ring done={goal.week.done} target={goal.days_per_week} />
        <div className="min-w-0">
          {title && <p className="text-2xl font-semibold leading-[30px] tracking-tight">{title}</p>}
          <p className={`text-[15px] leading-[21px] text-muted-foreground ${title ? "mt-1" : ""}`}>{line}</p>
        </div>
      </div>
      <WeekDays days={days} label="Days trained this week" />
      {notes.map((note) => <p key={note} className="text-[13px] leading-[18px] text-muted-foreground">{note}</p>)}
      <StreakRow streak={goal.streak} />
      </div>
    </LinkCard>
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

import { Check } from "lucide-react";
import { breakText, goalWeekDays, pendingText, streakFacts, weekWords } from "../../../utils/habitGoal";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";

const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function Ring({ done, target }) {
  const filled = Math.min(done / target, 1) * CIRCUMFERENCE;
  return (
    <div role="img" aria-label={`${done} of ${target} days this week`} className="relative h-[104px] w-[104px] shrink-0">
      <svg viewBox="0 0 104 104" fill="none" strokeWidth="11" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="52" cy="52" r={RADIUS} className="stroke-muted" />
        {filled > 0 && (
          <circle
            cx="52" cy="52" r={RADIUS} className="stroke-primary" strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums" aria-hidden="true">
        <span className="text-3xl font-bold leading-8 tracking-tight">{done}</span>
        <span className="text-[13px] leading-4 text-muted-foreground">of {target}</span>
      </div>
    </div>
  );
}

function DayDot({ day }) {
  const label = [day.name, day.isToday && "today", day.active && "trained"].filter(Boolean).join(", ");
  const fill = day.active ? "bg-primary text-primary-foreground" : day.isToday ? "" : day.isFuture ? "bg-muted" : "bg-muted/50 ring-1 ring-inset ring-border";
  return (
    <li
      aria-label={label}
      className={`flex flex-col items-center gap-1.5 text-xs ${day.isToday ? "text-foreground" : "text-muted-foreground"}`}
    >
      <span aria-hidden="true">{day.letter}</span>
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 items-center justify-center rounded-full ${fill} ${day.isToday ? "border-2 border-foreground" : ""}`}
      >
        {day.active && <Check className="h-3.5 w-3.5" strokeWidth={3.5} />}
      </span>
    </li>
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
  return (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Weekly goal</h2>
        <Button
          type="button" variant="link" aria-label="Edit weekly goal" onClick={onEdit}
          className="-my-2.5 -mr-3 h-11 min-w-[44px] px-3 text-[15px] font-semibold"
        >
          Edit
        </Button>
      </div>
      <div className="flex items-center gap-5">
        <Ring done={goal.week.done} target={goal.days_per_week} />
        <div className="min-w-0">
          {title && <p className="text-2xl font-semibold leading-[30px] tracking-tight">{title}</p>}
          <p className={`text-[15px] leading-[21px] text-muted-foreground ${title ? "mt-1" : ""}`}>{line}</p>
        </div>
      </div>
      <ul role="list" aria-label="Days trained this week" className="flex justify-between">
        {days.map((day) => <DayDot key={day.name} day={day} />)}
      </ul>
      {notes.map((note) => <p key={note} className="text-[13px] leading-[18px] text-muted-foreground">{note}</p>)}
      <StreakRow streak={goal.streak} />
    </Card>
  );
}

// A week's days, Monday to Sunday (`days`: weekActivity, optionally with `onBreak` / `missed`).
// One component for every day-dot row: size md (letters over checked dots, whole width) or sm (small dots, crew rows).
// look "a" (Progress: solid future, thick ring today) or "b" (Home: dashed future, thin green ring today).
// Each day says its state in words; past days without a workout are rest days unless marked missed (no nagging colors).
import { Check, Minus } from "lucide-react";
import { cn } from "../../lib/utils";

export function dayState(day) {
  if (day.active) return "done";
  if (day.onBreak) return "break";
  if (day.isToday) return "today";
  if (day.isFuture) return "future";
  return day.missed ? "missed" : "rest";
}

const WORDS = { done: "trained", break: "on a break", today: "", future: "upcoming", missed: "no workout", rest: "rest day" };

export function dayLabel(day) {
  const state = dayState(day);
  return [day.name, day.isToday && "today", WORDS[state]].filter(Boolean).join(", ");
}

const FILL = {
  a: {
    done: "bg-primary text-primary-foreground", today: "", future: "bg-muted", rest: "bg-muted/50 ring-1 ring-inset ring-border",
    missed: "ring-1 ring-inset ring-muted-foreground/50", break: "bg-muted text-muted-foreground",
  },
  b: {
    done: "bg-primary text-primary-foreground", today: "", future: "border border-dashed border-border", rest: "bg-muted",
    missed: "ring-1 ring-inset ring-muted-foreground/50", break: "bg-muted text-muted-foreground",
  },
};
const TODAY = { a: "border-2 border-foreground", b: "ring-2 ring-primary ring-offset-2 ring-offset-card" };

function Dot({ day, size, look }) {
  const state = dayState(day);
  const md = size === "md";
  return (
    <span
      aria-hidden="true"
      data-state={state}
      className={cn(
        "flex items-center justify-center rounded-full",
        md ? "aspect-square w-full" : "h-[14px] w-[14px]",
        FILL[look][state],
        day.isToday && (md || look === "a" ? TODAY[look] : "ring-1 ring-primary ring-offset-1 ring-offset-card"),
        !md && day.isToday && look === "a" && "border-2"
      )}
    >
      {md && state === "done" && <Check className="h-1/2 w-1/2" strokeWidth={3.5} />}
      {md && state === "break" && <Minus className="h-1/2 w-1/2" strokeWidth={3} />}
    </span>
  );
}

/** Days of one week. sm hides the letters (put WeekDayLetters once above a stack of sm rows). */
export function WeekDaysNext({ days, label, size = "md", look = "a", className }) {
  const md = size === "md";
  return (
    <ul role="list" aria-label={label} className={cn(md ? "flex justify-between" : "grid shrink-0 grid-cols-[repeat(7,14px)] gap-[4px]", className)}>
      {days.map((day) => (
        <li
          key={day.name}
          aria-label={dayLabel(day)}
          className={cn(md && "flex w-[28px] min-w-0 flex-col items-center gap-1.5 text-xs", day.isToday ? "text-foreground" : "text-muted-foreground")}
        >
          {md && <span aria-hidden="true">{day.letter}</span>}
          <Dot day={day} size={size} look={look} />
        </li>
      ))}
    </ul>
  );
}

/** The letters header for sm rows (for the eye only; each sm day has its own label). */
export function WeekDayLetters({ days, className }) {
  return (
    <div aria-hidden="true" className={cn("grid shrink-0 grid-cols-[repeat(7,14px)] gap-[4px] text-center text-[11px] text-muted-foreground", className)}>
      {days.map((day) => <span key={day.name} className={day.isToday ? "text-foreground" : ""}>{day.letter}</span>)}
    </div>
  );
}

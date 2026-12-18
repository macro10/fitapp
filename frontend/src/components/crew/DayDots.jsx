// A week as seven dots, Monday to Sunday (`days`: crewWeekDays). For the eye only: say it in words beside them.
import { cn } from "../../lib/utils";

// In px, like the avatars: they leave the room to the names when the text is enlarged
const DAYS_CLASS = "grid shrink-0 grid-cols-[repeat(7,14px)] gap-[4px]";

const dotClass = (day) => [
  "h-[14px] w-[14px] rounded-full",
  day.active ? "bg-primary" : !day.isToday && "bg-muted/50 ring-1 ring-inset ring-border",
  day.isToday && "border-2 border-foreground",
].filter(Boolean).join(" ");

export function DayDots({ days, className }) {
  return (
    <span aria-hidden="true" className={cn(DAYS_CLASS, className)}>
      {days.map((day) => <span key={day.name} className={dotClass(day)} />)}
    </span>
  );
}

export function DayLetters({ days, className }) {
  return (
    <div aria-hidden="true" className={cn(DAYS_CLASS, "text-center text-[11px] text-muted-foreground", className)}>
      {days.map((day) => <span key={day.name} className={day.isToday ? "text-foreground" : ""}>{day.letter}</span>)}
    </div>
  );
}

import { Check } from "lucide-react";

function Day({ day }) {
  const label = [day.name, day.isToday && "today", day.active && "trained"].filter(Boolean).join(", ");
  const fill = day.active ? "bg-primary text-primary-foreground" : day.isToday ? "" : day.isFuture ? "bg-muted" : "bg-muted/50 ring-1 ring-inset ring-border";
  return (
    <li
      aria-label={label}
      className={`flex w-[28px] min-w-0 flex-col items-center gap-1.5 text-xs ${day.isToday ? "text-foreground" : "text-muted-foreground"}`}
    >
      <span aria-hidden="true">{day.letter}</span>
      <span
        aria-hidden="true"
        className={`flex aspect-square w-full items-center justify-center rounded-full ${fill} ${day.isToday ? "border-2 border-foreground" : ""}`}
      >
        {day.active && <Check className="h-1/2 w-1/2" strokeWidth={3.5} />}
      </span>
    </li>
  );
}

/**
 * A week's days, Monday to Sunday, across the whole width (`days`: weekActivity). The dots are in px and shrink, so
 * that all seven fit when the text is enlarged.
 */
export function WeekDays({ days, label }) {
  return (
    <ul role="list" aria-label={label} className="flex justify-between">
      {days.map((day) => <Day key={day.name} day={day} />)}
    </ul>
  );
}

// Stat (docs/ui-conventions.md #4): big number, small label under it, optional comparison note.
import { cn } from "../../lib/utils";

export function Stat({ value, label, note, size, className, valueProps, ...rest }) {
  return (
    <div className={cn("min-w-0", className)} {...rest}>
      <p className={cn("break-words font-bold leading-tight tabular-nums", size === "lg" ? "text-3xl" : size === "sm" ? "text-lg" : "text-2xl")} {...valueProps}>
        {value}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
      {note && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{note}</p>}
    </div>
  );
}

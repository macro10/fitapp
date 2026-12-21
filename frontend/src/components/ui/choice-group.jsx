// One single choice (radio semantics, arrow keys move and choose): variant "segmented" (joined boxes, lb | kg)
// or "chips" (separate pills, muscle filters). Both wrap when there is no room (320 px, 200% text).
import { useId, useRef } from "react";
import { cn } from "../../lib/utils";

const SIZE = { sm: "min-h-[44px] px-2.5 text-xs", md: "min-h-[44px] px-3 text-sm", lg: "min-h-[52px] px-4 text-base" };

export function ChoiceGroup({ label, labelHidden = false, options, value, onChange, variant = "segmented", size = "md", className }) {
  const id = useId();
  const refs = useRef([]);
  const current = options.findIndex((o) => o.value === value);
  const focusIndex = current >= 0 ? current : 0;
  const chips = variant === "chips";

  const onKeyDown = (e, i) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    let next = step ? (i + step + options.length) % options.length : e.key === "Home" ? 0 : e.key === "End" ? options.length - 1 : null;
    if (next == null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div className={className}>
      <p id={id} className={cn("mb-1.5 text-sm font-medium", labelHidden && "sr-only")}>{label}</p>
      <div
        role="radiogroup"
        aria-labelledby={id}
        className={chips ? "flex flex-wrap gap-2" : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,4.5rem),1fr))] gap-px overflow-hidden rounded-md border bg-border"}
      >
        {options.map((option, i) => {
          const on = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === focusIndex ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "flex min-w-[44px] flex-col items-center justify-center py-1.5 font-medium transition-colors [overflow-wrap:anywhere]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                SIZE[size],
                chips ? "rounded-full border" : "",
                on ? "bg-primary text-primary-foreground" : chips ? "bg-card text-foreground hover:bg-accent/50" : "bg-card text-muted-foreground hover:bg-accent/50",
                on && chips && "border-primary"
              )}
            >
              <span>{option.label}</span>
              {option.description && <span className={cn("text-xs font-normal", on ? "opacity-90" : "text-muted-foreground")}>{option.description}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

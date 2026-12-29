// One single choice (radio semantics, arrow keys move and choose): variant "segmented" (joined boxes, lb | kg)
// or "chips" (separate pills, muscle filters). Both wrap when there is no room (320 px, 200% text).
// Option `disabled`: shown muted with aria-disabled, cannot be chosen, arrow keys skip it (still focusable by a tap).
// `tone="neutral"` (segmented): a soft gray pill on a card-colored track instead of the green choice.
// `labelId`: name it by a label already on screen instead of its own; option `ariaLabel`: what a screen reader says;
// `groupClassName`: layout of the radios (columns, a scroll row), merged over the default; `groupRef`: the radiogroup element.
import { useId, useRef } from "react";
import { cn } from "../../lib/utils";

const SIZE = { sm: "min-h-[44px] px-2.5 text-xs", md: "min-h-[44px] px-3 text-sm", lg: "min-h-[52px] px-4 text-base" };

export function ChoiceGroup({
  label, labelHidden = false, options, value, onChange, variant = "segmented", size = "md", className,
  disabled = false, labelId, groupClassName, groupRef, tone,
}) {
  const ownId = useId();
  const id = labelId ?? ownId;
  const refs = useRef([]);
  const current = options.findIndex((o) => o.value === value);
  const focusIndex = current >= 0 ? current : 0;
  const chips = variant === "chips";
  const neutral = tone === "neutral" && !chips;

  const onKeyDown = (e, i) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const n = options.length;
    const all = options.map((_, k) => k);
    const order = step ? all.map((k) => (i + step * (k + 1) + n * n) % n) : e.key === "Home" ? all : e.key === "End" ? all.reverse() : [];
    const next = order.find((k) => !options[k].disabled);
    if (next == null || disabled) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  };

  return (
    <div className={className}>
      {!labelId && <p id={id} className={cn("mb-1.5 text-sm font-medium", labelHidden && "sr-only")}>{label}</p>}
      <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby={id}
        aria-disabled={disabled || undefined}
        className={cn(
          chips ? "flex flex-wrap gap-2" : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,4.5rem),1fr))] gap-px overflow-hidden rounded-md border bg-border",
          neutral && "gap-0 rounded-[14px] border-0 bg-card p-[4px]",
          groupClassName
        )}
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
              aria-label={option.ariaLabel}
              disabled={disabled}
              aria-disabled={option.disabled || undefined}
              tabIndex={i === focusIndex ? 0 : -1}
              onClick={() => !option.disabled && onChange(option.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "flex min-w-[44px] flex-col items-center justify-center py-1.5 font-medium transition-colors [overflow-wrap:anywhere]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60",
                SIZE[size],
                chips ? "rounded-full border" : "",
                on ? "bg-primary text-primary-foreground" : chips ? "bg-card text-foreground hover:bg-accent/50" : "bg-card text-muted-foreground hover:bg-accent/50",
                on && chips && "border-primary",
                neutral && "rounded-[10px] px-1",
                neutral && on && "bg-muted text-foreground",
                option.disabled && "cursor-default opacity-50 hover:bg-card"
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

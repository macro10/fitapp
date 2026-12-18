// Grouped rows (docs/ui-conventions.md #5): settings-style rows in a rounded card, under a section label.
import { useId } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";
import { SectionLabel } from "./section-label";

export function RowGroup({ label, className, children }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={className}>
      <SectionLabel as="h3" id={headingId} className="px-1">{label}</SectionLabel>
      <div className="divide-y overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  );
}

const rowClass = "flex min-h-[44px] w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left text-sm";

function RowLabel({ icon: Icon, leading, label }) {
  return (
    <span className="flex min-w-0 flex-[1_1_auto] items-center gap-3 [overflow-wrap:anywhere]">
      {leading ?? (Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />)}
      {label}
    </span>
  );
}

/**
 * One row: an icon (or a leading node, like an avatar) and label on the left, then a value, a control or a chevron on the right.
 * With onClick the whole row is one button named "label, value"; with control the label names the control
 * (controlId for a single input, labelId for a group like a radiogroup that points to it). When label and
 * control don't fit on one line (narrow screen, large text) the control wraps below the label, never cut.
 */
export function Row({ icon, leading, label, value, onClick, chevron = true, control, controlId, labelId }) {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={value ? `${label}, ${value}` : label}
        className={cn(rowClass, "hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
      >
        <RowLabel icon={icon} leading={leading} label={label} />
        {(value || chevron) && (
          <span className="ml-auto flex items-center gap-1 whitespace-nowrap text-muted-foreground">
            {value}
            {chevron && <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </span>
        )}
      </button>
    );
  }
  if (control) {
    return (
      <div className={rowClass}>
        <label htmlFor={controlId} id={labelId} className="flex min-w-0 flex-[1_1_auto]">
          <RowLabel icon={icon} leading={leading} label={label} />
        </label>
        {control}
      </div>
    );
  }
  return (
    <div className={rowClass}>
      <RowLabel icon={icon} leading={leading} label={label} />
      {value && <span className="text-muted-foreground">{value}</span>}
    </div>
  );
}

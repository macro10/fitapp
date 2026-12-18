// The one PR look (docs/ui-conventions.md, gold = PR only): a small gold trophy, plus an optional
// short gold label ("PR", "2 PRs"). Everything around it (names, values, chips, headings) stays neutral.
import { Trophy } from "lucide-react";
import { cn } from "../../lib/utils";

export default function PrMark({ label, className, iconClassName }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-pr", className)}>
      <Trophy data-testid="pr-trophy" className={cn("h-3 w-3 shrink-0", iconClassName)} aria-hidden="true" />
      {label && <span className="font-medium">{label}</span>}
    </span>
  );
}

// A quiet PR chip: neutral text on a barely-there gold tint, gold only on the mark.
export const prChip = "inline-flex max-w-full items-center gap-1 rounded-full bg-pr/[0.06] px-2 py-0.5 text-[0.6875rem] font-medium text-foreground";

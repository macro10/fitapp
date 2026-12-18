// Section label (docs/ui-conventions.md #3): the small uppercase gray label above a group of content.
import { cn } from "../../lib/utils";

export function SectionLabel({ as: Tag = "h2", className, children, ...rest }) {
  return (
    <Tag className={cn("mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground", className)} {...rest}>
      {children}
    </Tag>
  );
}

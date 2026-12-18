// List showing the first `limit` items, then a "Show all N" toggle (docs/ui-conventions.md #6).
// The toggle stays the same button, so keyboard focus stays on it when the list grows or shrinks.
import { useState } from "react";
import { cn } from "../../lib/utils";

export function ShowAllList({ items, limit = 5, getKey, renderItem, className, itemClassName, ...rest }) {
  const [expanded, setExpanded] = useState(false);
  const more = items.length > limit;
  const shown = expanded || !more ? items : items.slice(0, limit);
  return (
    <div>
      <ul className={className} {...rest}>
        {shown.map((item, i) => (
          <li key={getKey ? getKey(item, i) : i} className={itemClassName}>
            {renderItem(item, i)}
          </li>
        ))}
      </ul>
      {more && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-primary hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

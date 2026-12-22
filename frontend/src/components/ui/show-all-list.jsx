// List showing the first `limit` items, then a "Show all N" toggle (docs/ui-conventions.md #6).
// `limit` 0 hides the whole list behind the toggle; `labels` { more, fewer } then name it ("PR history (4)").
// `name`: kept in screen state, so coming back shows it as left. The toggle stays the same button, so keyboard focus stays on it when the list grows or shrinks.
import { useScreenState } from "../../contexts/NavigationContext";

export function ShowAllList({ name, items, limit = 5, getKey, renderItem, className, itemClassName, labels, ...rest }) {
  if (!name && process.env.NODE_ENV !== "production") throw new Error("ShowAllList needs a `name`, unique on its screen");
  const [expanded, setExpanded] = useScreenState(`show-all:${name}`, false);
  const more = items.length > limit;
  const shown = expanded || !more ? items : items.slice(0, limit);
  return (
    <div>
      {(shown.length > 0 || limit > 0) && (
      <ul className={className} {...rest}>
        {shown.map((item, i) => (
          <li key={getKey ? getKey(item, i) : i} className={itemClassName}>
            {renderItem(item, i)}
          </li>
        ))}
      </ul>
      )}
      {more && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-primary hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? labels?.fewer ?? "Show fewer" : labels?.more ?? `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

// List showing the first `limit` items, then a "Show all N" toggle (docs/ui-conventions.md #6).
// renderItem(item, index, shown): `shown` = the items listed right now (so a row can be judged against them).
// `showLabel`: other words for the closed toggle; `expandedNote`: a quiet last line once everything listed is shown.
// `name`: kept in screen state, so coming back shows it as left. The toggle stays the same button, so keyboard focus stays on it when the list grows or shrinks.
import { useScreenState } from "../../contexts/NavigationContext";

export function ShowAllList({ name, items, limit = 5, getKey, renderItem, className, itemClassName, showLabel, expandedNote, ...rest }) {
  if (!name && process.env.NODE_ENV !== "production") throw new Error("ShowAllList needs a `name`, unique on its screen");
  const [expanded, setExpanded] = useScreenState(`show-all:${name}`, false);
  const more = items.length > limit;
  const shown = expanded || !more ? items : items.slice(0, limit);
  return (
    <div>
      <ul className={className} {...rest}>
        {shown.map((item, i) => (
          <li key={getKey ? getKey(item, i) : i} className={itemClassName}>
            {renderItem(item, i, shown)}
          </li>
        ))}
      </ul>
      {more && expanded && expandedNote && (
        <p className="border-t px-4 py-3 text-center text-xs text-muted-foreground">{expandedNote}</p>
      )}
      {more && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 flex min-h-[44px] w-full items-center justify-center rounded-xl text-sm font-medium text-primary hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? "Show fewer" : showLabel || `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}

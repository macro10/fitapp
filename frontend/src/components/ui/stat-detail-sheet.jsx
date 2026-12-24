// Stat Detail sheet: what one stat on a card means, in a fixed order: value + unit, meaning, trend,
// table (optional `table` [{ label, value }] + `tableLabel`, e.g. percentages), items (rows that link to their pages),
// more (a second list under its own `moreLabel` heading, e.g. PR history), comparison, action. An empty part is left out.
// `linkRows`: the rows of items and more are Link Rows (ADR 0010: chevron, pressed look edge to edge).
// Props come from an adapter in utils/statDetail.js; `loading`/`error` + `onRetry` stand in for items
// fetched on open. Open state: the card's `useSheetState("stat:<name>")`, so it reopens on the way back from a row,
// scrolled as it was left (screen state "overlay:stat-scroll:<name>", `name` defaults to the title).
import { useId, useLayoutEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useScreenState } from "../../contexts/NavigationContext";
import { Button } from "./button";
import { LoadError } from "./load-error";
import { SessionHistory } from "./session-history";
import { Sheet, SheetContent } from "./sheet";
import { TrendChart } from "./trend-chart";

function Action({ action }) {
  const className = "h-12 w-full rounded-xl text-base";
  if (action.to) {
    return <Button asChild className={className}><Link to={action.to}>{action.label}</Link></Button>;
  }
  return <Button type="button" className={className} onClick={action.onClick}>{action.label}</Button>;
}

// Link Rows carry their own side padding: the list gives the sheet's back so the pressed look reaches the edges
const Rows = ({ linkRows, ...props }) =>
  linkRows ? <div className="-mx-5"><SessionHistory compact linkRows linkRowClassName="px-5" {...props} /></div> : <SessionHistory compact {...props} />;

function Items({ items, itemsLabel, loading, error, onRetry, linkRows }) {
  if (loading) {
    return <div role="status" aria-label={`Loading ${itemsLabel}`} className="h-32 animate-pulse rounded-xl bg-muted" />;
  }
  if (error) return <LoadError title={`Couldn't load ${itemsLabel.toLowerCase()}`} error={error} onRetry={onRetry} className="py-6" />;
  return <Rows rows={items} label={itemsLabel} linkRows={linkRows} />;
}

export function StatDetailSheet({
  open, onOpenChange, title, value, unit, meaning, trend, items, itemsLabel = "History", comparison, comparisonSpoken, action,
  more, moreLabel = "More", linkRows = false, table, tableLabel = "Table", loading = false, error = null, onRetry, name = title,
}) {
  const showItems = loading || error || items?.length > 0;
  const moreId = useId();
  const [body, setBody] = useState(null);
  // An overlay screen state: dropped like the open state when the screen is left by back
  const [keptTop, setKeptTop] = useScreenState(`overlay:stat-scroll:${name}`, 0);
  const scroller = body?.closest(".overflow-y-auto");
  // Left through a link: remember the scroll (one more history entry follows, this one keeps it)
  const keepScroll = (e) => {
    if (scroller && e.target.closest?.("a[href]")) setKeptTop(scroller.scrollTop);
  };
  // Back again: once the content is there (items fetched on open too), put it where it was, then forget it
  useLayoutEffect(() => {
    if (!scroller || loading || !keptTop) return;
    scroller.scrollTop = keptTop;
    setKeptTop(0);
  }, [scroller, loading, keptTop, setKeptTop]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={title}
        footer={action && <div data-section="action"><Action action={action} /></div>}
        onClickCapture={keepScroll}
      >
        <div ref={setBody} className="space-y-5 pb-5">
          <div data-section="value" className="flex items-baseline gap-2">
            <span className="text-4xl font-semibold text-foreground num">{value}</span>
            {unit && <span className="text-base text-muted-foreground">{unit}</span>}
          </div>
          {meaning && <p data-section="meaning" className="text-sm leading-5 text-muted-foreground">{meaning}</p>}
          {trend?.data?.length > 0 && (
            <div data-section="trend"><TrendChart height={176} {...trend} /></div>
          )}
          {table?.length > 0 && (
            <ul data-section="table" aria-label={tableLabel} className="grid grid-cols-[repeat(auto-fit,minmax(max(6rem,40%),1fr))] gap-x-6 text-sm tabular-nums">
              {table.map((row) => (
                <li key={row.label} data-testid="table-row" className="flex justify-between border-b py-2">
                  <span className="text-muted-foreground">{row.label}</span>
                  <span className="font-medium text-foreground">{row.value}</span>
                </li>
              ))}
            </ul>
          )}
          {showItems && (
            // named once: a list called like the sheet itself (PR history) needs no section of that name around it
            <section data-section="items" aria-label={itemsLabel === title ? undefined : itemsLabel}>
              <Items items={items} itemsLabel={itemsLabel} loading={loading} error={error} onRetry={onRetry} linkRows={linkRows} />
            </section>
          )}
          {more?.length > 0 && (
            // the heading is the one name of the section and its list
            <section data-section="more" aria-labelledby={moreId}>
              <h3 id={moreId} className="mb-1 text-sm font-medium text-muted-foreground">{moreLabel}</h3>
              {/* label is not the list's name here (labelledBy is): it keys the list's kept state (Show all) */}
              <Rows rows={more} label={moreLabel} labelledBy={moreId} linkRows={linkRows} />
            </section>
          )}
          {comparison && (
            <p data-section="comparison" className="text-sm leading-5 text-foreground">
              {comparisonSpoken
                ? <><span aria-hidden="true">{comparison}</span><span className="sr-only">{comparisonSpoken}</span></>
                : comparison}
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

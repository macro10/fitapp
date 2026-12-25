// Stat Detail sheet: what one stat on a card means, in a fixed order: value + unit, meaning, trend,
// table (optional `table` [{ label, value }] + `tableLabel`, e.g. percentages), items (rows that link to their pages),
// more (a second list under its own `moreLabel` heading, e.g. PR history), comparison, action. An empty part is left out.
// `linkRows`: the rows of items and more are Link Rows (ADR 0010: chevron, pressed look edge to edge).
// Calmer parts, each opt-in (Est. 1RM sheet): `aside` beside the value; `info` puts the meaning behind an info button in
// the header, shown in place; table rows marked `extra` wait behind `tableMore` { label, less } and `tableColumns` 1
// stacks the table; `links` [{ id, label, detail, aside, to | onOpen }] are Link Rows to a page or to another sheet.
// Shown info and the expanded table are overlay screen states: kept on the way back from a row, gone once closed.
// Verdict sheets (Consistency): `verdict` (a heading, with the meaning as its one line) stands in for the value, `bars`
// (ui/week-bars.jsx props) for the trend, `itemsToggle` { label, aside } keeps the items behind one row (an overlay
// screen state too), `action.variant` picks the button look. Strength goal: `goalChart` (ui/goal-chart.jsx props) is its
// picture; its lift link leaves the sheet open, so Back from the lift returns to it.
// Props come from an adapter in utils/statDetail.js; `loading`/`error` + `onRetry` stand in for items
// fetched on open, or for the whole body while a sheet has no value or verdict yet (Consistency without its weeks). Open state: the card's `useSheetState("stat:<name>")`, so it reopens on the way back from a row,
// scrolled as it was left (screen state "overlay:stat-scroll:<name>", `name` defaults to the title).
import { useId, useLayoutEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "../../lib/utils";
import { useScreenState } from "../../contexts/NavigationContext";
import { Button } from "./button";
import { LinkRow } from "./link-card";
import { LoadError } from "./load-error";
import { SessionHistory } from "./session-history";
import { Sheet, SheetContent } from "./sheet";
import { TrendChart } from "./trend-chart";
import { GoalChart } from "./goal-chart";
import { WeekBars } from "./week-bars";

function Action({ action }) {
  // the label wraps inside the button at large text sizes: the height follows it, never under 48px
  const className = "h-auto min-h-[3rem] w-full whitespace-normal rounded-xl px-4 py-2.5 text-center text-base leading-6";
  if (action.to) {
    return <Button asChild variant={action.variant} className={className}><Link to={action.to}>{action.label}</Link></Button>;
  }
  return <Button type="button" variant={action.variant} className={className} onClick={action.onClick}>{action.label}</Button>;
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

// One row of `links`: what it is, its fact, a quiet aside (date or count); the whole line is its accessible name
function LinkLine({ link }) {
  const { label, detail, aside, to, onOpen } = link;
  return (
    <LinkRow
      className="px-5"
      afterRound="focus-visible:after:ring-inset"
      {...(onOpen ? { onOpen, "aria-haspopup": "dialog" } : { to })}
      aria-label={[label, detail, aside].filter(Boolean).join(", ")}
      title={(
        <span className="flex flex-wrap items-baseline gap-x-3 text-sm font-normal">
          {label && <span className="w-[4.875rem] shrink-0 text-muted-foreground">{label}</span>}
          <span className="min-w-0 flex-1 font-medium">{detail}</span>
          {aside && <span className="whitespace-nowrap text-[13px] text-muted-foreground tabular-nums">{aside}</span>}
        </span>
      )}
    />
  );
}

export function StatDetailSheet({
  open, onOpenChange, title, value, unit, meaning, trend, items, itemsLabel = "History", comparison, comparisonSpoken, action,
  more, moreLabel = "More", linkRows = false, table, tableLabel = "Table", loading = false, error = null, onRetry, name = title,
  aside, info = false, tableColumns, tableMore, links, verdict, bars, itemsToggle, goalChart,
}) {
  const moreId = useId();
  const meaningId = useId();
  const [infoShown, setInfoShown] = useScreenState(`overlay:stat-info:${name}`, false);
  const [allRows, setAllRows] = useScreenState(`overlay:stat-table:${name}`, false);
  const [itemsShown, setItemsShown] = useScreenState(`overlay:stat-items:${name}`, false);
  const showItems = (loading || error || items?.length > 0) && (!itemsToggle || itemsShown);
  const showMeaning = meaning && !verdict && (!info || infoShown);
  const rows = tableMore && !allRows ? table?.filter((row) => !row.extra) : table;
  // Closed: the next opening starts calm again
  const change = (next) => {
    if (!next) {
      if (infoShown) setInfoShown(false);
      if (allRows) setAllRows(false);
      if (itemsShown) setItemsShown(false);
    }
    onOpenChange(next);
  };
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
    <Sheet open={open} onOpenChange={change}>
      <SheetContent
        title={title}
        headerAction={info && meaning && (
          <button
            type="button"
            aria-label="What this number means"
            aria-expanded={Boolean(infoShown)}
            aria-controls={infoShown ? meaningId : undefined}
            onClick={() => setInfoShown(!infoShown)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Info aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
        footer={action && <div data-section="action"><Action action={action} /></div>}
        onClickCapture={keepScroll}
      >
        <div ref={setBody} className="space-y-5 pb-5">
          {verdict ? (
            <div data-section="verdict">
              <h3 className="text-[length:min(26px,7vw)] font-bold leading-8 tracking-tight text-foreground">{verdict}</h3>
              {meaning && <p className="mt-1.5 text-[15px] leading-[21px] text-muted-foreground">{meaning}</p>}
            </div>
          ) : value != null && (
            <div data-section="value" className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-4xl font-semibold text-foreground num">{value}</span>
              {unit && <span className="text-base text-muted-foreground">{unit}</span>}
              {aside && <span className="ml-auto text-sm text-muted-foreground tabular-nums">{aside}</span>}
            </div>
          )}
          {showMeaning && <p id={meaningId} data-section="meaning" className="text-sm leading-5 text-muted-foreground">{meaning}</p>}
          {trend?.data?.length > 0 && (
            <div data-section="trend"><TrendChart height={176} {...trend} /></div>
          )}
          {goalChart?.points?.length > 0 && <div data-section="goal-chart"><GoalChart {...goalChart} /></div>}
          {bars?.weeks?.length > 0 && <div data-section="bars"><WeekBars {...bars} /></div>}
          {rows?.length > 0 && (
            <div>
              <ul
                data-section="table"
                aria-label={tableLabel}
                className={tableColumns === 1 ? "text-sm tabular-nums" : "grid grid-cols-[repeat(auto-fit,minmax(max(6rem,40%),1fr))] gap-x-6 text-sm tabular-nums"}
              >
                {rows.map((row) => (
                  <li key={row.label} data-testid="table-row" className="flex justify-between border-b py-2">
                    <span className="text-muted-foreground">{row.label}</span>
                    <span className="font-medium text-foreground">{row.value}</span>
                  </li>
                ))}
              </ul>
              {tableMore && (
                // the same button in both states, so focus stays on it
                <button
                  type="button"
                  aria-expanded={Boolean(allRows)}
                  onClick={() => setAllRows(!allRows)}
                  className="-mb-2 min-h-[44px] w-full rounded-md text-left text-sm font-semibold text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {allRows ? tableMore.less : tableMore.label}
                </button>
              )}
            </div>
          )}
          {links?.length > 0 && (
            <ul data-section="links" className="-mx-5 divide-y border-y">
              {links.map((link) => <li key={link.id}><LinkLine link={link} /></li>)}
            </ul>
          )}
          {itemsToggle && items?.length > 0 && (
            // right under the table: one more row of it; the same button in both states, so focus stays on it
            <button
              type="button"
              aria-expanded={Boolean(itemsShown)}
              aria-label={`${itemsToggle.label}, ${itemsToggle.aside}`}
              onClick={() => setItemsShown(!itemsShown)}
              className={cn("flex min-h-[52px] w-full items-center gap-2.5 rounded-md border-b text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring", rows?.length > 0 && "!mt-0")}
            >
              <span className="flex-1 font-medium text-foreground">{itemsToggle.label}</span>
              <span className="text-muted-foreground tabular-nums">{itemsToggle.aside}</span>
              <ChevronDown aria-hidden="true" className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", itemsShown && "rotate-180")} />
            </button>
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

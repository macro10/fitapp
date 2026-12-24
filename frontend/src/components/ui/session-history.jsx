// The one dated-list look (logger history sheet, exercise sessions, body weight, recaps, ...):
// an optional trend chart with a metric switch on top, then rows "date ... value" over a muted detail line.
// rows (newest first): { id, date (ISO), dateLabel?, detail?, value?, prKinds?, metrics?: { [key]: number|null } };
// `detailLabel`: the detail as screen readers hear it, where the shown one is shortened ("prev" -> "previous best");
// `labelledBy`: id of a heading that names the list instead of `label` (the name is then there once);
// a row without `value` shows the chosen metric (nothing when there are no metrics); `dateLabel` replaces the date
// (week ranges, a goal's name); `to` makes the row a link (`linkRows`: a Link Row, ADR 0010, the pressed look edge to edge:
// give the list no side padding; `valueHeader` names the value column once above them and a row's `valueLabel` keeps
// that name in its link's accessible name; `linkRowClassName`: other side padding where the list sits in a wider gutter). metrics: [{ key, label, unit, formatValue, zero? }].
// `oneLine`: a row is one line "date  detail  value" (session rows: "Dec 19  3 × 8 @ 195  247"), wrapping only when
// enlarged text leaves no room; `valueHeader` then also heads plain rows, and a row's `valueUnit` is read out after its value.
// `markBest`: the trophy sits on one row only, the highest `rank` among the rows shown (ties: the newest), named "Best";
// rows' `prKinds` are then not marked (a badge on every row says nothing, ui-conventions 13 rule 9).
// `name` (default: label) keys the kept metric and Show all, unique on its screen.
// onRowAction(row): trailing 44px button; rowActionLabel is a word ("Delete" -> "Delete Nov 27") or (row, date) => label.
// When the action takes its row out, focus moves to the next row's action (or the previous one at the end).
import { useEffect, useMemo, useRef } from "react";
import { useScreenState } from "../../contexts/NavigationContext";
import { Link } from "react-router-dom";
import { ChevronRight, Trash2 } from "lucide-react";
import { cn } from "../../lib/utils";
import { formatShortDate } from "../../utils/formatDate";
import { ChoiceGroup } from "./choice-group";
import { ShowAllList } from "./show-all-list";
import { TrendChart } from "./trend-chart";
import PrMark from "./pr-mark";
import { LinkRow } from "./link-card";

/** The row the trophy goes on: the highest `rank` among `rows` (newest first, so a tie goes to the newest). */
const bestRow = (rows) => rows.reduce((best, row) => (row.rank != null && (best == null || row.rank > best.rank) ? row : best), null);

function Detail({ row }) {
  if (row.detail == null || row.detail === "") return null;
  return (
    <div className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {row.detailLabel ? <><span aria-hidden="true">{row.detail}</span><span className="sr-only">{row.detailLabel}</span></> : row.detail}
    </div>
  );
}

export function SessionHistory({
  rows, metrics = [], compact = false, label = "History", name = label, limit = 7, emptyText,
  onRowAction, rowActionLabel = "Delete", actionDisabled = false, RowActionIcon = Trash2, chartHeight = 176, className, linkRows = false, linkRowClassName, valueHeader, labelledBy, oneLine = false, markBest = false,
}) {
  const [key, setKey] = useScreenState(`session-metric:${name}`, metrics[0]?.key);
  const listRef = useRef(null);
  const actedOn = useRef(null);
  const metric = metrics.find((m) => m.key === key) ?? metrics[0];
  const data = useMemo(
    () => (metric ? [...rows].reverse().filter((r) => r.metrics?.[metric.key] != null).map((r) => ({ x: r.date, value: r.metrics[metric.key] })) : []),
    [rows, metric],
  );

  const shownCount = useRef(rows.length);
  useEffect(() => {
    const removed = rows.length < shownCount.current;
    shownCount.current = rows.length;
    const index = actedOn.current;
    if (!removed || index == null) return;
    actedOn.current = null;
    // only when focus was lost with the row (on body), never taken from where the person moved it
    if (document.activeElement && document.activeElement !== document.body) return;
    const buttons = listRef.current?.querySelectorAll("[data-row-action]") ?? [];
    buttons[Math.min(index, buttons.length - 1)]?.focus();
  }, [rows]);

  if (!rows.length) return emptyText ? <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p> : null;

  const valueOf = (row) => {
    if (row.value !== undefined) return row.value;
    if (!metric || oneLine) return null;
    const v = row.metrics?.[metric.key];
    return v == null ? "—" : metric.formatValue(v);
  };

  return (
    <div className={cn("space-y-3", className)}>
      {!compact && metric && (
        <div className="space-y-2">
          {metrics.length > 1 && (
            <ChoiceGroup label={`${label} chart`} labelHidden size="sm" value={metric.key} onChange={setKey}
              options={metrics.map((m) => ({ value: m.key, label: m.label }))} />
          )}
          <TrendChart data={data} label={metric.label} unit={metric.unit} formatValue={metric.formatValue} zero={metric.zero} height={chartHeight} />
        </div>
      )}
      <div ref={listRef}>
      {(linkRows || oneLine) && valueHeader && (
        // lines up with the values: the rows' side padding + chevron + gap
        <div aria-hidden="true" data-testid="value-header" className={cn("flex justify-end pt-2 text-xs text-muted-foreground", linkRows && "pl-4 pr-12")}>{valueHeader}</div>
      )}
      <ShowAllList
        name={`sessions:${name}`}
        items={rows}
        limit={limit}
        {...(labelledBy ? { "aria-labelledby": labelledBy } : { "aria-label": label })}
        getKey={(row, i) => row.id ?? i}
        className="divide-y"
        renderItem={(row, _i, shown) => {
          const date = row.dateLabel ?? formatShortDate(row.date);
          const value = valueOf(row);
          const line = oneLine && (
            <>
              <span className="min-w-[3.25rem] shrink-0 whitespace-nowrap font-medium">{date}</span>
              <span className="min-w-0 flex-1 basis-24 font-normal text-muted-foreground [overflow-wrap:anywhere]">
                {row.detailLabel ? <><span aria-hidden="true">{row.detail}</span><span className="sr-only">{row.detailLabel}</span></> : row.detail}
              </span>
              {/* drops under the sets, right-aligned, when enlarged text leaves no room beside them */}
              <span className="ml-auto flex shrink-0 items-center gap-2 font-normal tabular-nums">
                {markBest && row === bestRow(shown) && <><PrMark iconClassName="h-4 w-4" /><span className="sr-only">Best</span></>}
                {value != null && (
                  <span>
                    {row.valueLabel && <span className="sr-only">{row.valueLabel} </span>}
                    {value}
                    {row.valueUnit && <span className="sr-only"> {row.valueUnit}</span>}
                  </span>
                )}
              </span>
            </>
          );
          if (oneLine && !onRowAction) {
            if (linkRows && row.to) {
              return (
                <div data-testid="session-row">
                  <LinkRow to={row.to} afterRound="focus-visible:after:ring-inset" className={linkRowClassName}
                    linkClassName="flex min-w-0 flex-wrap items-baseline gap-x-3 text-sm font-normal" title={line} />
                </div>
              );
            }
            return <div data-testid="session-row" className="flex min-h-[44px] flex-wrap items-center gap-x-3 py-3 text-sm">{line}</div>;
          }
          const body = (
            <>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className={cn("flex min-w-0 items-center gap-1.5 text-sm font-medium", row.dateLabel == null && "whitespace-nowrap")}>
                    {date}
                    {row.prKinds?.length > 0 && <PrMark label="PR" className="text-xs" />}
                  </span>
                  {value != null && <span className="shrink-0 whitespace-nowrap text-sm tabular-nums">{value}</span>}
                </div>
                <Detail row={row} />
              </div>
              {row.to && !onRowAction && <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />}
            </>
          );
          if (linkRows && row.to && !onRowAction) {
            return (
              <div data-testid="session-row">
                <LinkRow
                  to={row.to}
                  afterRound="focus-visible:after:ring-inset"
                  className={linkRowClassName}
                  linkClassName="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-sm font-medium"
                  title={
                    <>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
                        {date}
                        {row.prKinds?.length > 0 && <PrMark label="PR" className="text-xs" />}
                      </span>
                      {/* wraps under the date when enlarged text leaves no room beside it; units stay glued to their number */}
                      {value != null && (
                        <span className="min-w-0 font-normal tabular-nums">
                          {row.valueLabel && <span className="sr-only">{row.valueLabel} </span>}
                          {value}
                        </span>
                      )}
                    </>
                  }
                >
                  <Detail row={row} />
                </LinkRow>
              </div>
            );
          }
          const actionLabel = typeof rowActionLabel === "function" ? rowActionLabel(row, date) : `${rowActionLabel} ${date}`;
          return (
            <div data-testid="session-row" className={cn("flex items-center gap-2", !row.to && "py-2.5")}>
              {row.to ? (
                <Link to={row.to} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-md py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {body}
                </Link>
              ) : body}
              {onRowAction && (
                <button type="button" data-row-action disabled={actionDisabled}
                  onClick={() => { actedOn.current = rows.indexOf(row); onRowAction(row); }} aria-label={actionLabel}
                  className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <RowActionIcon className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        }}
      />
      </div>
    </div>
  );
}

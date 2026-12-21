// The workout screen's single exercise list: done, in-progress and queued (template) rows.
// Each row opens its exercise screen; done/queued rows can be removed/skipped by swipe or ⋯.
import { CheckCircle2, ChevronRight, Circle, CircleDot, MinusCircle, SkipForward } from "lucide-react";
import { ActionMenu } from "../ui/action-menu";
import { Skeleton } from "../ui/skeleton";
import PrMark from "../ui/pr-mark";

import { SwipeableRow } from "../ui/swipeable-row";

// Live PR mark of a done row or member
const LivePr = () => (
  <span role="img" aria-label="Personal record" className="inline-flex items-center align-middle" data-testid="live-pr">
    <PrMark label="PR" className="text-xs" />
  </span>
);

const STATE = {
  done: { icon: CheckCircle2, iconClass: "text-primary", label: "Done", open: "Edit" },
  inProgress: { icon: CircleDot, iconClass: "text-primary", label: "In progress", open: "Continue" },
  queued: { icon: Circle, iconClass: "text-muted-foreground", label: "Queued", open: "Log" },
};

/**
 * `rows`: [{ key, state: 'done'|'inProgress'|'queued', name (null while loading),
 *            detail, volume?, members?, onOpen, onRemove? }]
 * `members` ([{ key, name, detail }]) makes the row a superset card listing its members.
 */
export function WorkoutExerciseList({ rows }) {
  if (!rows.length) return null;
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-label="Exercises">
      {rows.map((row) => (
        <li key={row.key} data-testid="workout-exercise">
          {row.onRemove ? (
            <SwipeableRow
              onDelete={row.onRemove}
              actionText={row.state === "queued" ? "Skip" : "Remove"}
              actionLabel={row.state === "queued" ? `Skip ${row.name ?? "exercise"}` : `Remove ${label(row)}`}
            >
              <Row row={row} />
            </SwipeableRow>
          ) : (
            <Row row={row} />
          )}
        </li>
      ))}
    </ul>
  );
}

const label = (row) => (row.members ? `superset ${row.name ?? ""}`.trim() : row.name ?? "exercise");

function Row({ row }) {
  const { icon: Icon, iconClass, label: stateLabel, open } = STATE[row.state];
  const name = label(row);
  const removeLabel = row.state === "queued" ? "Skip" : "Remove";
  const what = row.members ? "superset" : "exercise";
  if (row.members) {
    return (
      <div className="flex items-center bg-card pr-1">
        <button
          type="button"
          onClick={row.onOpen}
          disabled={!row.onOpen}
          aria-label={`${open} ${name}${row.ariaNote ? `, ${row.ariaNote}` : ""}`}
          data-testid="superset-card"
          className="flex min-h-[56px] min-w-0 flex-1 items-start gap-3 py-2.5 pl-4 pr-2 text-left transition-colors hover:bg-accent/30 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconClass}`} aria-hidden="true" />
          <span className="sr-only">{stateLabel}:</span>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Superset</span>
              <span className="text-xs text-muted-foreground num">{row.volume ?? row.detail}</span>
            </span>
            <span className="flex flex-col gap-0.5 border-l-2 border-primary/40 pl-2.5">
              {row.members.map((m) => (
                <span key={m.key} className="flex flex-wrap items-baseline justify-between gap-x-2" data-testid="superset-member">
                  <span className="min-w-0 flex-1 basis-24 break-words font-medium">
                    {m.name ?? <Skeleton className="h-5 w-32" />}
                    {m.pr && <> <LivePr /></>}
                  </span>
                  <span className={`shrink-0 text-sm num ${row.state === "done" ? "" : "text-muted-foreground"}`}>
                    {m.detail}
                  </span>
                </span>
              ))}
            </span>
          </span>
          {row.state !== "done" && <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        </button>
        {row.onRemove ? (
          <ActionMenu
            label={`${name} actions`}
            items={[{
              label: `${removeLabel} ${what}`,
              icon: row.state === "queued" ? SkipForward : MinusCircle,
              onSelect: row.onRemove,
              destructive: row.state !== "queued",
            }]}
          />
        ) : (
          <span className="w-11 shrink-0" aria-hidden="true" />
        )}
      </div>
    );
  }
  return (
    <div className="flex min-h-[56px] items-center bg-card pr-1">
      <button
        type="button"
        onClick={row.onOpen}
        disabled={!row.onOpen}
        aria-label={`${open} ${name}${row.ariaNote ? `, ${row.ariaNote}` : ""}`}
        className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 text-left transition-colors hover:bg-accent/30 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Icon className={`h-5 w-5 shrink-0 ${iconClass}`} aria-hidden="true" />
        <span className="sr-only">{stateLabel}:</span>
        {/* A long detail goes below the name */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
          <span className="min-w-0 flex-1 basis-24 break-words font-medium">
            {row.name ?? <Skeleton className="h-5 w-32" />}
            {row.pr && <> <LivePr /></>}
          </span>
          <span className="ml-auto flex flex-col items-end text-right leading-tight">
            <span className={`text-sm num ${row.state === "done" ? "" : "text-muted-foreground"}`}>
              {row.detail}
            </span>
            {row.volume && (
              <span className="text-xs text-muted-foreground num">{row.volume}</span>
            )}
          </span>
        </span>
        {row.state !== "done" && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </button>
      {row.onRemove ? (
        <ActionMenu
          label={`${name} actions`}
          items={[{
            label: `${removeLabel} exercise`,
            icon: row.state === "queued" ? SkipForward : MinusCircle,
            onSelect: row.onRemove,
            destructive: row.state !== "queued",
          }]}
        />
      ) : (
        <span className="w-11 shrink-0" aria-hidden="true" />
      )}
    </div>
  );
}

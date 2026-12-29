// "Lifts" on the Area page: counted and new lifts, and the ones not done for 8 weeks folded under "Older (2)".
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/utils";
import { shortLiftName } from "../../utils/shortNames";
import { LiftRow } from "./LiftRow";

export function LiftsList({ lifts, period, selectedId, onSelect, olderOpen, onToggleOlder }) {
  const older = lifts.filter((lift) => lift.status === "older");
  const current = lifts.filter((lift) => lift.status !== "older");
  const row = (lift) => (
    <LiftRow key={lift.exercise_id} lift={lift} name={shortLiftName(lift, { among: lifts })} period={period}
      selected={lift.exercise_id === selectedId} onSelect={onSelect} />
  );
  return (
    <section aria-labelledby="area-lifts-title">
      <h2 id="area-lifts-title" className="mb-2.5 text-xl font-semibold tracking-tight">Lifts</h2>
      <div className="overflow-hidden rounded-3xl bg-card">
        {current.length > 0 && <ul className="divide-y">{current.map(row)}</ul>}
        {older.length > 0 && (
          <>
            <button type="button" aria-expanded={olderOpen} onClick={onToggleOlder}
              className={cn("flex min-h-[48px] w-full items-center justify-between px-4 text-sm font-medium text-muted-foreground",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", current.length > 0 && "border-t")}>
              Older ({older.length})
              <ChevronDown className={cn("h-4 w-4", olderOpen && "rotate-180")} aria-hidden="true" />
            </button>
            {olderOpen && <ul className="divide-y border-t">{older.map(row)}</ul>}
          </>
        )}
      </div>
    </section>
  );
}

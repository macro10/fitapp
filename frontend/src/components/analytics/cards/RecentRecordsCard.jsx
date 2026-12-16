// "Recent records" on Progress: the newest PRs across exercises, each row opening its exercise.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getRecentRecords } from "../../../api";
import { useWeightUnit } from "../../../contexts/PreferencesContext";
import { cn } from "../../../lib/utils";
import { formatPrGain, formatPrSet, PR_LABEL } from "../../../utils/exerciseDetail";
import { relativeDay } from "../../../utils/workoutWeeks";
import { Button } from "../../ui/button";

const FIRST_ROWS = 3;
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function RecordRow({ record }) {
  const unit = useWeightUnit();
  return (
    <Link
      to={`/exercises/${record.exercise_id}`}
      className={cn("-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3", focusRing)}
    >
      <span className="min-w-0">
        <span className="block break-words text-[15px] font-medium leading-5">{record.exercise_name}</span>{" "}
        <span className="block text-[13px] leading-[18px] text-muted-foreground">
          {relativeDay(record.workout_day)} · {PR_LABEL[record.kind]}
        </span>
      </span>{" "}
      <span className="shrink-0 whitespace-nowrap text-right num">
        <span className="block text-[15px] font-semibold leading-5">{formatPrSet(record, unit)}</span>{" "}
        <span className="block text-[13px] leading-[18px] text-primary">{formatPrGain(record, unit)}</span>
      </span>
    </Link>
  );
}

function Records({ records }) {
  const [all, setAll] = useState(false);
  return (
    <div>
      <ul aria-label="Recent records" className="divide-y">
        {(all ? records : records.slice(0, FIRST_ROWS)).map((record) => (
          <li key={`${record.workout_id}-${record.exercise_id}`}>
            <RecordRow record={record} />
          </li>
        ))}
      </ul>
      {records.length > FIRST_ROWS && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className={cn("min-h-[44px] rounded-md text-sm text-muted-foreground underline-offset-4 hover:underline", focusRing)}
        >
          {all ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

export default function RecentRecordsCard() {
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [records, setRecords] = useState([]);

  const latest = useRef(0); // an older answer must not replace a newer one

  // `quiet`: a refresh keeps the rows on screen, also when it fails
  const load = useCallback(async ({ quiet = false } = {}) => {
    const call = ++latest.current;
    if (!quiet) setStatus("loading");
    try {
      const { records: newest } = await getRecentRecords();
      if (call !== latest.current) return;
      setRecords(newest);
      setStatus("ready");
    } catch {
      if (call === latest.current) setStatus((s) => (quiet && s === "ready" ? s : "error"));
    }
  }, []);
  useEffect(() => {
    load();
    // Like the Consistency card: a page reopened later must show what was logged since
    const onVisible = () => {
      if (document.visibilityState === "visible") load({ quiet: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  if (status === "loading") {
    return <div role="status" aria-label="Loading recent records" className="h-60 animate-pulse rounded-2xl bg-muted" />;
  }

  const hasRecords = status === "ready" && records.length > 0;

  return (
    <section aria-labelledby="recent-records-title" className={cn("space-y-3 rounded-2xl border bg-card p-5", hasRecords && "space-y-1 pb-2")}>
      <h2 id="recent-records-title" className="text-lg font-semibold leading-6 tracking-normal md:text-lg">Recent records</h2>
      {status === "error" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>Couldn't load your records.</p>
          <Button variant="outline" className="h-11" onClick={() => load()}>Retry</Button>
        </div>
      )}
      {status === "ready" && !hasRecords && (
        <p className="text-sm leading-5 text-muted-foreground">Beat one of your earlier bests and it shows up here.</p>
      )}
      {hasRecords && <Records records={records} />}
    </section>
  );
}

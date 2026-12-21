// Earlier weeks (/recap): the weeks with a workout, newest first. Each opens its recap.
import { getRecaps } from "../../api";
import { LoadError } from "../ui/load-error";
import { useKeptData } from "../../hooks/useKeptData";
import { toDateKey } from "../../utils/bodyWeight";
import { RECAPS_KEY } from "../../utils/keptWorkouts";
import { recapPath, weekDates } from "../../utils/recap";
import { TopBar } from "../ui/top-bar";
import { SessionHistory } from "../ui/session-history";
import { useBack } from "../../contexts/NavigationContext";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const DAYS_METRIC = [{ key: "days", label: "Days trained", unit: "", formatValue: (n) => `${count(n, "day")} trained`, zero: true }];

export default function RecapsPage() {
  const goBack = useBack("/analytics");
  const { data: weeks, status, error, reload } = useKeptData(RECAPS_KEY, () => getRecaps(toDateKey()));

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title="Your weeks" onBack={goBack} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4">
        {status === "loading" && (
          <div role="status" aria-label="Loading your weeks" className="h-64 animate-pulse rounded-2xl bg-muted" />
        )}
        {status === "error" && (
          <LoadError title="Couldn't load your weeks" error={error} onRetry={reload} />
        )}
        {status === "ready" && weeks.length === 0 && (
          <p className="py-10 text-center text-muted-foreground">Weeks you train in are kept here.</p>
        )}
        {status === "ready" && weeks.length > 0 && (
          <SessionHistory
            label="Your weeks"
            className="rounded-2xl border bg-card px-5 py-3"
            metrics={DAYS_METRIC}
            rows={weeks.map((week) => ({
              id: week.starts_on,
              date: week.starts_on,
              dateLabel: weekDates(week.starts_on),
              to: recapPath(week.starts_on),
              detail: `${count(week.workouts, "workout")}${week.finished ? "" : " · so far"}`,
              metrics: { days: week.trained_days },
            }))}
          />
        )}
      </main>
    </div>
  );
}

// Earlier weeks (/recap): the weeks with a workout, newest first. Each opens its recap.
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { getRecaps } from "../../api";
import useGoBack from "../../hooks/useGoBack";
import { useKeptData } from "../../hooks/useKeptData";
import { toDateKey } from "../../utils/bodyWeight";
import { RECAPS_KEY } from "../../utils/keptWorkouts";
import { recapPath, weekDates } from "../../utils/recap";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function RecapsPage() {
  const goBack = useGoBack("/analytics");
  const { data: weeks, status, reload } = useKeptData(RECAPS_KEY, () => getRecaps(toDateKey()));

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title="Your weeks" onBack={goBack} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4">
        {status === "loading" && (
          <div role="status" aria-label="Loading your weeks" className="h-64 animate-pulse rounded-2xl bg-muted" />
        )}
        {status === "error" && (
          <div role="alert" className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
            <p>Couldn't load your weeks.</p>
            <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
          </div>
        )}
        {status === "ready" && weeks.length === 0 && (
          <p className="py-10 text-center text-muted-foreground">Weeks you train in are kept here.</p>
        )}
        {status === "ready" && weeks.length > 0 && (
          <ul className="divide-y rounded-2xl border bg-card px-5">
            {weeks.map((week) => (
              <li key={week.starts_on}>
                <Link
                  to={recapPath(week.starts_on)}
                  className="flex min-h-[44px] items-center justify-between gap-3 rounded-md py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>
                    <span className="block font-semibold num">{weekDates(week.starts_on)}</span>
                    <span className="block text-sm text-muted-foreground num">
                      {count(week.trained_days, "day")} trained · {count(week.workouts, "workout")}{!week.finished && " · so far"}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

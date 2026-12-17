// One week's recap (/recap/:monday), opened from the card on Home and from "Earlier weeks".
import { useParams } from "react-router-dom";
import { getRecap } from "../../api";
import { usePreferences, useWeightUnit } from "../../contexts/PreferencesContext";
import useGoBack from "../../hooks/useGoBack";
import { useKeptData } from "../../hooks/useKeptData";
import { toDateKey } from "../../utils/bodyWeight";
import { recapKey } from "../../utils/keptWorkouts";
import { weekDates } from "../../utils/recap";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";
import RecapWeek from "./RecapWeek";

/** The recap, or null when there is none for that week. */
async function fetchRecap(monday) {
  try {
    return await getRecap(monday, toDateKey());
  } catch (err) {
    if (err.response?.status === 404) return null;
    throw err;
  }
}

export default function RecapPage() {
  const { monday } = useParams();
  const unit = useWeightUnit();
  const { gender } = usePreferences();
  const goBack = useGoBack("/analytics");
  const { data: recap, status, reload } = useKeptData(recapKey(monday), () => fetchRecap(monday));

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title="Your week" onBack={goBack} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4">
        {status === "loading" && (
          <div role="status" aria-label="Loading your week" className="h-64 animate-pulse rounded-2xl bg-muted" />
        )}
        {status === "error" && (
          <div role="alert" className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
            <p>Couldn't load your week.</p>
            <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
          </div>
        )}
        {status === "ready" && !recap && (
          <p className="py-10 text-center text-muted-foreground">Nothing here for this week.</p>
        )}
        {status === "ready" && recap && (
          <>
            <p className="mb-3 px-1 text-sm text-muted-foreground">
              {weekDates(recap.starts_on)}{!recap.finished && ", so far"}
            </p>
            <RecapWeek recap={recap} unit={unit} gender={gender} />
          </>
        )}
      </main>
    </div>
  );
}

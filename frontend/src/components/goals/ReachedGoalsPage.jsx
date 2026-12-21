// Reached Strength Goals (/goals/reached), newest first. Each opens the workout that reached it and can be removed.
import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { deleteStrengthGoal, getReachedStrengthGoals } from "../../api";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useKeptData } from "../../hooks/useKeptData";
import { REACHED_GOALS_KEY } from "../../utils/keptWorkouts";
import { formatShortDate } from "../../utils/formatDate";
import { formatGoalTarget } from "../../utils/strengthGoal";
import { ConfirmSheet } from "../ui/sheet";
import { TopBar } from "../ui/top-bar";
import { SessionHistory } from "../ui/session-history";
import { LoadError } from "../ui/load-error";
import { useBack } from "../../contexts/NavigationContext";

const goalTarget = (goal, unit) => `${goal.exercise.name} ${formatGoalTarget(goal, unit)}`;

export default function ReachedGoalsPage() {
  const unit = useWeightUnit();
  const goBack = useBack("/analytics");
  const { data: goals, status, error, reload, setData } = useKeptData(REACHED_GOALS_KEY, getReachedStrengthGoals);
  const [busy, setBusy] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [asking, setAsking] = useState(null);

  const remove = async (id) => {
    setBusy(true);
    setRemoveFailed(false);
    try {
      await deleteStrengthGoal(id);
      setData((current) => current?.filter((goal) => goal.id !== id));
    } catch {
      setRemoveFailed(true);
    }
    setBusy(false);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title="Reached goals" onBack={goBack} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4">
        {status === "loading" && (
          <div role="status" aria-label="Loading reached goals" className="h-40 animate-pulse rounded-2xl bg-muted" />
        )}
        {status === "error" && (
          <LoadError title="Couldn't load your reached goals" error={error} onRetry={reload} />
        )}
        {status === "ready" && goals.length === 0 && (
          <p className="py-10 text-center text-muted-foreground">Goals you reach are kept here.</p>
        )}
        {status === "ready" && goals.length > 0 && (
          <SessionHistory
            label="Reached goals"
            className="rounded-2xl border bg-card pl-5 pr-2"
            rows={goals.map((goal) => ({
              id: goal.id,
              date: goal.reached_on,
              dateLabel: <span className="line-clamp-2 break-words font-semibold">{goal.exercise.name}</span>,
              value: <span className="font-semibold">{formatGoalTarget(goal, unit)}</span>,
              detail: `Reached ${formatShortDate(goal.reached_on)}`,
              to: `/workouts/${goal.workout_id}`,
              goal,
            }))}
            onRowAction={(row) => setAsking(row.goal)}
            rowActionLabel={(row) => `Remove ${goalTarget(row.goal, unit)}`}
            RowActionIcon={X}
            actionDisabled={busy}
          />
        )}
        <ConfirmSheet
          open={asking != null}
          onOpenChange={(open) => !open && setAsking(null)}
          title="Remove this goal?"
          description={asking ? `${goalTarget(asking, unit)} leaves this list. Your workouts stay as they are.` : ""}
          icon={Trash2}
          confirmLabel="Remove"
          cancelLabel="Keep goal"
          onConfirm={() => remove(asking.id)}
        />
        {removeFailed && <p role="alert" className="mt-3 text-sm">Couldn't remove the goal. Try again.</p>}
      </main>
    </div>
  );
}

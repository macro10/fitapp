// Reached Strength Goals (/goals/reached), newest first. Each opens the workout that reached it and can be removed.
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { deleteStrengthGoal, getReachedStrengthGoals } from "../../api";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { formatShortDate } from "../../utils/formatDate";
import { formatGoalTarget } from "../../utils/strengthGoal";
import { Button } from "../ui/button";
import { TopBar } from "../ui/top-bar";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "../ui/alert-dialog";

function ReachedGoal({ goal, unit, busy, onRemove }) {
  const target = `${goal.exercise.name} ${formatGoalTarget(goal, unit)}`;
  return (
    <li className="flex items-center gap-2">
      <Link
        to={`/workouts/${goal.workout_id}`}
        className="min-w-0 flex-1 rounded-md py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-start justify-between gap-3 font-semibold">
          <span className="line-clamp-2 min-w-0 break-words">{goal.exercise.name}</span>
          <span className="shrink-0 whitespace-nowrap num">{formatGoalTarget(goal, unit)}</span>
        </span>
        <span className="block text-sm text-muted-foreground num">Reached {formatShortDate(goal.reached_on)}</span>
      </Link>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" disabled={busy}
            aria-label={`Remove ${target}`}>
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this goal?</AlertDialogTitle>
            <AlertDialogDescription>{target} leaves this list. Your workouts stay as they are.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Keep</AlertDialogCancel>
            <AlertDialogAction className="h-11" onClick={onRemove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

export default function ReachedGoalsPage() {
  const unit = useWeightUnit();
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [goals, setGoals] = useState([]);
  const [busy, setBusy] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      setGoals(await getReachedStrengthGoals());
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async (id) => {
    setBusy(true);
    setRemoveFailed(false);
    try {
      await deleteStrengthGoal(id);
      setGoals((current) => current.filter((goal) => goal.id !== id));
    } catch {
      setRemoveFailed(true);
    }
    setBusy(false);
  };

  const goBack = () => {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate("/analytics", { replace: true });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title="Reached goals" onBack={goBack} />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4">
        {status === "loading" && (
          <div role="status" aria-label="Loading reached goals" className="h-40 animate-pulse rounded-2xl bg-muted" />
        )}
        {status === "error" && (
          <div role="alert" className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
            <p>Couldn't load your reached goals.</p>
            <Button variant="outline" className="h-11" onClick={load}>Retry</Button>
          </div>
        )}
        {status === "ready" && goals.length === 0 && (
          <p className="py-10 text-center text-muted-foreground">Goals you reach are kept here.</p>
        )}
        {status === "ready" && goals.length > 0 && (
          <ul className="divide-y rounded-2xl border bg-card pl-5 pr-2">
            {goals.map((goal) => (
              <ReachedGoal key={goal.id} goal={goal} unit={unit} busy={busy} onRemove={() => remove(goal.id)} />
            ))}
          </ul>
        )}
        {removeFailed && <p role="alert" className="mt-3 text-sm">Couldn't remove the goal. Try again.</p>}
      </main>
    </div>
  );
}

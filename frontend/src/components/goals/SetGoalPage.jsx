// Strength Goal form. /goals/new: the lift comes from the exercise selector (?for=goal) in the route
// state; /goals/:id edits the target and deadline (the lift is fixed) or removes the goal.
// Weights are entered in the user's Weight Unit; an untouched weight is saved back as it was entered.
import { useCallback, useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Minus, Plus } from "lucide-react";
import {
  createStrengthGoal, deleteStrengthGoal, getStrengthGoal, getStrengthGoalBest, updateStrengthGoal,
} from "../../api";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useFormMemory } from "../../hooks/useFormMemory";
import { toDateKey } from "../../utils/bodyWeight";
import { defaultStep, maxWeight } from "../../utils/setEntry";
import { isBodyweight } from "../../utils/setLoad";
import { compareWithBest, formatBest, MAX_GOAL_REPS, suggestTarget } from "../../utils/strengthGoal";
import { formatWeightNumber } from "../../utils/weight";
import { Button } from "../ui/button";
import { BottomActionBar } from "../ui/bottom-action-bar";
import { TopBar } from "../ui/top-bar";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "../ui/alert-dialog";

const PICK_LIFT = "/workout/exercise-selector?for=goal";

/** The server's plain-words refusal, or the first field's message. */
function refusal(err) {
  const error = err?.response?.data?.error;
  const field = error?.fields && Object.values(error.fields).flat()[0];
  return field || (err?.response?.status === 400 && error?.message) || "Couldn't save your goal. Try again.";
}

function NumberStepper({ label, unit, value, step, min, max, decimal = false, onChange }) {
  const n = Number(value) || 0;
  // trims float noise (1.25 steps)
  const nudge = (delta) => onChange(String(Math.min(Math.max(Math.round((n + delta) * 100) / 100, min), max)));
  const name = label.toLowerCase();
  return (
    <div className="flex min-w-0 flex-col items-center gap-2.5 rounded-2xl border bg-card px-2 py-4">
      <label htmlFor={`goal-${name}`} className="text-sm text-muted-foreground">{label}</label>
      <div className="flex w-full items-baseline justify-center gap-1">
        <input
          id={`goal-${name}`}
          type="number"
          inputMode={decimal ? "decimal" : "numeric"}
          step={decimal ? "any" : 1}
          min={min}
          max={max}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 min-w-[44px] rounded-md bg-transparent text-right text-3xl min-[360px]:text-4xl font-bold tabular-nums outline-none [appearance:textfield] focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          style={{ width: `${Math.min(Math.max(value.length, 1), 6) + 0.5}ch` }}
        />
        <span className="text-[15px] font-medium text-muted-foreground">{unit}</span>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" className="h-11 w-14 rounded-xl" aria-label={`Less ${name}`}
          disabled={n <= min} onClick={() => nudge(-step)}>
          <Minus className="h-5 w-5" />
        </Button>
        <Button type="button" variant="secondary" className="h-11 w-14 rounded-xl" aria-label={`More ${name}`}
          disabled={n >= max} onClick={() => nudge(step)}>
          <Plus className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
}

function RemoveGoal({ onRemove, disabled }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="h-11 w-full text-muted-foreground" disabled={disabled}>
          Remove goal
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove this goal?</AlertDialogTitle>
          <AlertDialogDescription>Your workouts stay as they are.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">Keep goal</AlertDialogCancel>
          <AlertDialogAction className="h-11" onClick={onRemove}>Remove</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function GoalForm({ goal, exercise, best, lifted, unit, onDone }) {
  const navigate = useNavigate();
  const bodyweight = isBodyweight(exercise);
  const [initial] = useState(() => {
    const target = goal
      ? { weight: formatWeightNumber(goal.weight, unit, goal.weight_unit), reps: goal.reps }
      : suggestTarget(lifted, exercise, unit);
    return { weight: String(target.weight), reps: String(target.reps) };
  });
  // The unit is part of the key: typed numbers mean nothing in the other one
  const [{ weight, reps, deadline }, change, { forget }] = useFormMemory(
    `goal:${goal ? goal.id : `new:${exercise.id}`}:${unit}`, { ...initial, deadline: goal?.deadline || "" }
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const today = toDateKey();
  const step = defaultStep(unit);

  const bestSet = formatBest(best, exercise, unit);
  const comparison = weight !== "" && reps !== ""
    ? compareWithBest({ weight: Number(weight), unit, reps: Number(reps) }, best, exercise)
    : null;

  const run = async (action, failure) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      forget();
      onDone();
    } catch (err) {
      setError(failure(err));
      setBusy(false);
    }
  };

  const submit = (ev) => {
    ev.preventDefault();
    const w = Number(weight);
    const r = Number(reps);
    if (weight === "" || !(w >= 0 && w <= maxWeight(unit)) || (w === 0 && !bodyweight)) {
      setError(bodyweight
        ? `Enter an added weight from 0 to ${maxWeight(unit)} ${unit}.`
        : `Enter a weight above 0, up to ${maxWeight(unit)} ${unit}.`);
      return;
    }
    if (!Number.isInteger(r) || r < 1 || r > MAX_GOAL_REPS) {
      setError(`Enter 1 to ${MAX_GOAL_REPS} reps.`);
      return;
    }
    const entered = goal && weight === initial.weight
      ? { weight: goal.weight, weight_unit: goal.weight_unit }
      : { weight: Math.round(w * 100) / 100, weight_unit: unit };
    const target = { ...entered, reps: r, deadline: deadline || null, today };
    run(
      () => (goal ? updateStrengthGoal(goal.id, target) : createStrengthGoal({ exercise_id: exercise.id, ...target })),
      refusal
    );
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Strength goal" className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-4">
        <h2 className="text-2xl font-semibold md:text-2xl">What do you want to lift?</h2>

        <div className="flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold leading-6">{exercise.name}</p>
            <p className="text-sm leading-5 text-muted-foreground num">
              {bestSet ? `Your best: ${bestSet}` : "No best yet"}
            </p>
          </div>
          {!goal && (
            <Button type="button" variant="ghost" className="h-11 shrink-0 font-semibold text-primary"
              onClick={() => navigate(PICK_LIFT, { replace: true })}>
              Change
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <NumberStepper label={bodyweight ? "Added weight" : "Weight"} unit={unit} decimal
            value={weight} step={step} min={bodyweight ? 0 : step} max={maxWeight(unit)} onChange={(v) => change({ weight: v })} />
          <NumberStepper label="Reps" unit="reps" value={reps} step={1} min={1} max={MAX_GOAL_REPS} onChange={(v) => change({ reps: v })} />
        </div>

        <div className="space-y-1 rounded-2xl border bg-card px-5 py-4">
          {comparison && <p aria-live="polite" className="text-[17px] font-semibold leading-6">{comparison}</p>}
          <p className="text-sm leading-5 text-muted-foreground">
            Counted as reached when you log this set. Estimated 1RM shows progress until then.
          </p>
        </div>

        <div className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-3 rounded-2xl border bg-card px-5 py-2">
          <label htmlFor="goal-deadline">
            Deadline <span className="text-muted-foreground">(optional)</span>
          </label>
          <span className="ml-auto flex items-center gap-1">
            <input id="goal-deadline" type="date" min={today} value={deadline}
              onChange={(e) => change({ deadline: e.target.value })}
              className="h-11 rounded-md bg-transparent text-right font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring dark:[color-scheme:dark]" />
            {deadline && (
              <Button type="button" variant="ghost" className="h-11 px-2 text-muted-foreground"
                aria-label="Clear deadline" onClick={() => change({ deadline: "" })}>
                Clear
              </Button>
            )}
          </span>
        </div>

        {goal && (
          <RemoveGoal disabled={busy}
            onRemove={() => run(() => deleteStrengthGoal(goal.id), () => "Couldn't remove your goal. Try again.")} />
        )}
      </main>
      <BottomActionBar
        primary={<Button type="submit" className="h-12 rounded-xl text-base" disabled={busy}>{goal ? "Save" : "Set goal"}</Button>}
      >
        {error && <p role="alert" className="text-sm">{error}</p>}
      </BottomActionBar>
    </form>
  );
}

export default function SetGoalPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const unit = useWeightUnit();
  const picked = location.state?.exercise;
  const pickedId = picked?.id;
  const [state, setState] = useState({ status: "loading" }); // loading | ready (goal, best, lifted) | error | notFound
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id && !pickedId) return undefined;
    let alive = true;
    setState({ status: "loading" });
    const request = id
      ? getStrengthGoal(id).then((goal) => ({ goal, best: goal.best }))
      : getStrengthGoalBest(pickedId, toDateKey()).then(({ best, lifted }) => ({ goal: null, best, lifted }));
    request
      .then((data) => { if (alive) setState({ status: "ready", ...data }); })
      .catch((err) => {
        if (alive) setState({ status: id && err?.response?.status === 404 ? "notFound" : "error" });
      });
    return () => { alive = false; };
  }, [id, pickedId, attempt]);

  const goBack = useCallback(() => {
    if (location.key && location.key !== "default") navigate(-1);
    else navigate("/analytics", { replace: true });
  }, [location.key, navigate]);

  if (!id && !picked) return <Navigate to={PICK_LIFT} replace />;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title={id ? "Strength goal" : "New strength goal"} onBack={goBack} />
      {state.status === "loading" && (
        <div role="status" aria-label="Loading goal" className="mx-auto mt-4 h-64 w-[calc(100%-2rem)] max-w-xl animate-pulse rounded-2xl bg-muted" />
      )}
      {state.status === "notFound" && (
        <p className="px-4 py-10 text-center text-muted-foreground">This goal isn't here anymore.</p>
      )}
      {state.status === "error" && (
        <div role="alert" className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-xl space-y-2 rounded-2xl border bg-card p-4 text-sm">
          <p>Couldn't load this lift.</p>
          <Button variant="outline" className="h-11" onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        </div>
      )}
      {state.status === "ready" && (
        // keyed by unit: a preference that arrives late restarts the form in the right unit
        <GoalForm key={unit} goal={state.goal} exercise={state.goal?.exercise ?? picked} best={state.best}
          lifted={state.lifted} unit={unit} onDone={goBack} />
      )}
    </div>
  );
}

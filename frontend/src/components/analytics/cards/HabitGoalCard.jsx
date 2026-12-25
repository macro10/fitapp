import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { cancelBreak, changeBreak, getHabitGoal, planBreak, removeHabitGoal, setHabitGoal } from "../../../api";
import { useAuth } from "../../../contexts/AuthContext";
import { useKeptData } from "../../../hooks/useKeptData";
import { toDateKey } from "../../../utils/bodyWeight";
import { GOAL_QUESTION, isSetupHidden, pendingText, rememberSetupHidden, setupText } from "../../../utils/habitGoal";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Skeleton } from "../../ui/skeleton";
import HabitGoalDialog from "./HabitGoalDialog";
import HabitGoalPicker from "./HabitGoalPicker";
import HabitGoalWeek from "./HabitGoalWeek";

/** Habit Goal: this week against it, or a dismissible setup card (then a small link) without one. `onChange()` after a saved change;
 * `onAsking(bool)` while the setup card shows; `onReady()` once it has an answer or failed. */
export default function HabitGoalCard({ onChange, onAsking, onReady }) {
  const { username } = useAuth();
  // { goal, today }: the answer and the local date it is for
  const { data: loaded, status, reload, setData: setLoaded } = useKeptData("habit-goal", async () => {
    const today = toDateKey();
    return { goal: await getHabitGoal(today), today };
  }, { refreshOnVisible: true });
  const [editing, setEditing] = useState(false);
  const [setupHidden, setSetupHidden] = useState(() => isSetupHidden(username));
  const section = useRef(null);
  const moveFocus = useRef(false);
  const opener = useRef(null); // the button that opened the dialog: focus goes back to it
  const setupLink = useRef(null); // after "Remove goal" the opener is gone: this link replaces it
  const openEditor = (e) => {
    opener.current = e.currentTarget;
    if (loaded.today !== toDateKey()) reload(); // left open past midnight: the dialog offers dates
    setEditing(true);
  };

  const target = loaded ? loaded.goal.days_per_week : undefined;
  const asking = Boolean(loaded) && target === null && !setupHidden && !loaded.goal.pending;
  useEffect(() => { onAsking?.(asking); }, [asking, onAsking]);

  useEffect(() => { if (status !== "loading") onReady?.(); }, [status, onReady]);

  // The button that was pressed is gone once a goal appears or goes away
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    section.current?.focus();
  }, [loaded]);

  const hideSetup = () => {
    rememberSetupHidden(username);
    setSetupHidden(true);
    section.current?.focus(); // "Not now" is gone after this
  };

  const [changes, setChanges] = useState(0); // the weeks carry their goal: the row asks again after each one
  const change = async (request) => {
    const today = toDateKey();
    const goal = await request(today);
    moveFocus.current = (goal.days_per_week === null) !== (loaded.goal.days_per_week === null);
    setLoaded({ goal, today });
    setChanges((n) => n + 1);
    setEditing(false);
    onChange?.();
  };
  const save = (days) => change((today) => setHabitGoal(days, today));
  const remove = async () => {
    await change(removeHabitGoal);
    hideSetup(); // they chose to have no goal: don't ask again
  };

  const goal = loaded?.goal;
  const hasGoal = goal && goal.days_per_week !== null;

  let content;
  if (!goal) {
    content = status === "error" ? (
      <Card role="alert" className="flex flex-col items-center gap-3 rounded-2xl px-6 py-8 text-center">
        <p className="text-sm leading-5 text-muted-foreground">Couldn't load your weekly goal.</p>
        <Button type="button" variant="outline" className="h-11" onClick={reload}>
          <RotateCcw aria-hidden="true" /> Retry
        </Button>
      </Card>
    ) : (
      <div role="status" aria-label="Loading weekly goal" data-testid="habit-goal-loading">
        <Skeleton className="h-[246px] rounded-2xl" />
      </div>
    );
  } else if (hasGoal) {
    content = <HabitGoalWeek goal={goal} today={loaded.today} changes={changes} onEdit={openEditor} />;
  } else if (setupHidden || goal.pending) {
    content = (
      <div className="flex flex-wrap items-center gap-x-3">
        <Button ref={setupLink} type="button" variant="link" className="-ml-1 h-11 px-1 text-sm" onClick={openEditor}>
          Set a weekly goal
        </Button>
        {goal.pending && <span className="text-[13px] text-muted-foreground">{pendingText(goal.pending)}</span>}
      </div>
    );
  } else {
    content = (
      <Card className="flex flex-col gap-4 rounded-2xl p-5 pb-3">
        <div>
          <h2 className="text-[22px] font-semibold leading-7 md:text-[22px]">{GOAL_QUESTION}</h2>
          <p className="mt-2 text-[15px] leading-[21px] text-muted-foreground">{setupText(goal.suggested_days_per_week)}</p>
        </div>
        <HabitGoalPicker initial={goal.suggested_days_per_week} onSave={save}>
          <Button type="button" variant="ghost" className="h-11 text-muted-foreground" onClick={hideSetup}>Not now</Button>
        </HabitGoalPicker>
      </Card>
    );
  }

  return (
    <section ref={section} tabIndex={-1} aria-label="Weekly goal" className="min-w-0 focus:outline-none">
      {content}
      {goal && (
        <HabitGoalDialog
          open={editing}
          onOpenChange={setEditing}
          returnFocus={() => [opener.current, setupLink.current, section.current].find((el) => el?.isConnected)?.focus()}
          goal={goal}
          today={loaded.today}
          onSave={save}
          onRemove={remove}
          onPlanBreak={(startsOn, weeks) => change((today) => planBreak(startsOn, weeks, today))}
          onChangeBreak={(id, weeks) => change((today) => changeBreak(id, weeks, today))}
          onCancelBreak={(id) => change((today) => cancelBreak(id, today))}
        />
      )}
    </section>
  );
}

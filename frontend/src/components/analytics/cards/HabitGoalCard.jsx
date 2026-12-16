import { useCallback, useEffect, useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { getHabitGoal, removeHabitGoal, setHabitGoal } from "../../../api";
import { useAuth } from "../../../contexts/AuthContext";
import { toDateKey } from "../../../utils/bodyWeight";
import { goalWeekDays, isSetupHidden, pendingText, rememberSetupHidden, weekWords } from "../../../utils/habitGoal";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../ui/dialog";
import { Skeleton } from "../../ui/skeleton";
import HabitGoalPicker from "./HabitGoalPicker";

const QUESTION = "How many days a week do you want to train?";
const RADIUS = 45;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const setupText = (suggested) =>
  `${suggested ? `You've averaged about ${suggested} a week lately. ` : ""}Start with something you can keep.`;

function Ring({ done, target }) {
  const filled = Math.min(done / target, 1) * CIRCUMFERENCE;
  return (
    <div role="img" aria-label={`${done} of ${target} days this week`} className="relative h-[104px] w-[104px] shrink-0">
      <svg viewBox="0 0 104 104" fill="none" strokeWidth="11" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="52" cy="52" r={RADIUS} className="stroke-muted" />
        {filled > 0 && (
          <circle
            cx="52" cy="52" r={RADIUS} className="stroke-primary" strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRCUMFERENCE}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums" aria-hidden="true">
        <span className="text-3xl font-bold leading-8 tracking-tight">{done}</span>
        <span className="text-[13px] leading-4 text-muted-foreground">of {target}</span>
      </div>
    </div>
  );
}

function DayDot({ day }) {
  const label = [day.name, day.isToday && "today", day.active && "trained"].filter(Boolean).join(", ");
  const fill = day.active ? "bg-primary text-primary-foreground" : day.isToday ? "" : day.isFuture ? "bg-muted" : "bg-muted/50 ring-1 ring-inset ring-border";
  return (
    <li
      aria-label={label}
      className={`flex flex-col items-center gap-1.5 text-xs ${day.isToday ? "text-foreground" : "text-muted-foreground"}`}
    >
      <span aria-hidden="true">{day.letter}</span>
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 items-center justify-center rounded-full ${fill} ${day.isToday ? "border-2 border-foreground" : ""}`}
      >
        {day.active && <Check className="h-3.5 w-3.5" strokeWidth={3.5} />}
      </span>
    </li>
  );
}

function GoalWeek({ goal, today, onEdit }) {
  const days = goalWeekDays(goal, today);
  const { title, line } = weekWords(goal, days);
  const pending = pendingText(goal.pending);
  return (
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Weekly goal</h2>
        <Button
          type="button" variant="link" aria-label="Edit weekly goal" onClick={onEdit}
          className="-my-2.5 -mr-3 h-11 min-w-[44px] px-3 text-[15px] font-semibold"
        >
          Edit
        </Button>
      </div>
      <div className="flex items-center gap-5">
        <Ring done={goal.week.done} target={goal.days_per_week} />
        <div className="min-w-0">
          {title && <p className="text-2xl font-semibold leading-[30px] tracking-tight">{title}</p>}
          <p className={`text-[15px] leading-[21px] text-muted-foreground ${title ? "mt-1" : ""}`}>{line}</p>
        </div>
      </div>
      <ul role="list" aria-label="Days trained this week" className="flex justify-between">
        {days.map((day) => <DayDot key={day.name} day={day} />)}
      </ul>
      {pending && <p className="text-[13px] leading-[18px] text-muted-foreground">{pending}</p>}
    </Card>
  );
}

/** Habit Goal: this week against it, or a dismissible setup card (then a small link) without one. `onGoal(days | null)` tells the page. */
export default function HabitGoalCard({ onGoal }) {
  const { username } = useAuth();
  const [loaded, setLoaded] = useState(null); // { goal, today }: the answer and the local date it is for
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [setupHidden, setSetupHidden] = useState(() => isSetupHidden(username));
  const latest = useRef(0); // an older answer must not replace a newer one
  const section = useRef(null);
  const moveFocus = useRef(false);
  const opener = useRef(null); // the button that opened the dialog: focus goes back to it
  const openEditor = (e) => {
    opener.current = e.currentTarget;
    setEditing(true);
  };
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const call = ++latest.current;
    const today = toDateKey();
    setFailed(false);
    try {
      const goal = await getHabitGoal(today);
      if (call === latest.current) setLoaded({ goal, today });
    } catch {
      if (call === latest.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const target = loaded ? loaded.goal.days_per_week : undefined;
  useEffect(() => {
    if (target !== undefined) onGoal?.(target);
  }, [target, onGoal]);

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

  const change = async (request) => {
    const today = toDateKey();
    const goal = await request(today);
    latest.current += 1;
    moveFocus.current = (goal.days_per_week === null) !== (loaded.goal.days_per_week === null);
    setLoaded({ goal, today });
    setEditing(false);
  };
  const save = (days) => change((today) => setHabitGoal(days, today));
  const remove = async () => {
    await change(removeHabitGoal);
    hideSetup(); // they chose to have no goal: don't ask again
  };

  const goal = loaded?.goal;
  const hasGoal = goal && goal.days_per_week !== null;
  const ending = goal?.pending?.days_per_week === null;

  let content;
  if (!goal) {
    content = failed ? (
      <Card role="alert" className="flex flex-col items-center gap-3 rounded-2xl px-6 py-8 text-center">
        <p className="text-sm leading-5 text-muted-foreground">Couldn't load your weekly goal.</p>
        <Button type="button" variant="outline" className="h-11" onClick={load}>
          <RotateCcw aria-hidden="true" /> Retry
        </Button>
      </Card>
    ) : (
      <div role="status" aria-label="Loading weekly goal" data-testid="habit-goal-loading">
        <Skeleton className="h-[246px] rounded-2xl" />
      </div>
    );
  } else if (hasGoal) {
    content = <GoalWeek goal={goal} today={loaded.today} onEdit={openEditor} />;
  } else if (setupHidden || goal.pending) {
    content = (
      <div className="flex flex-wrap items-center gap-x-3">
        <Button type="button" variant="link" className="-ml-1 h-11 px-1 text-sm" onClick={openEditor}>
          Set a weekly goal
        </Button>
        {goal.pending && <span className="text-[13px] text-muted-foreground">{pendingText(goal.pending)}</span>}
      </div>
    );
  } else {
    content = (
      <Card className="flex flex-col gap-4 rounded-2xl p-5 pb-3">
        <div>
          <h2 className="text-[22px] font-semibold leading-7 md:text-[22px]">{QUESTION}</h2>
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
      {/* Stays open while saving, so a failed save is always seen */}
      <Dialog open={editing} onOpenChange={(open) => !saving && setEditing(open)}>
        <DialogContent
          className="w-[calc(100%-2rem)] rounded-2xl"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            (opener.current?.isConnected ? opener.current : section.current)?.focus();
          }}
        >
          <DialogHeader className="pr-6 text-left">
            <DialogTitle className="text-[22px] leading-7 md:text-[22px]">{QUESTION}</DialogTitle>
            <DialogDescription>
              {hasGoal ? "Pick something you can keep." : setupText(goal?.suggested_days_per_week)}
            </DialogDescription>
          </DialogHeader>
          <HabitGoalPicker
            initial={goal?.pending?.days_per_week ?? goal?.days_per_week ?? goal?.suggested_days_per_week}
            onSave={save}
            onRemove={hasGoal && !ending ? remove : undefined}
            onSaving={setSaving}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}

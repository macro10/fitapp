import { useEffect, useRef, useState } from "react";
import { useSubmit } from "../../../hooks/useSubmit";
import { GOAL_QUESTION, breakErrorText, breakLengths, breakText, setupText, weeksPassed } from "../../../utils/habitGoal";
import { Button } from "../../ui/button";
import { Sheet, SheetContent, SheetPinnedFooter } from "../../ui/sheet";
import BreakForm from "./BreakForm";
import HabitGoalPicker from "./HabitGoalPicker";

/** The running or coming Break, with what can be done about it. */
function CurrentBreak({ current, today, disabled, onChangeLength, onCancel, onSaving }) {
  const { saving, error, submit } = useSubmit(onSaving);
  const busy = saving || disabled;
  const running = current.starts_on <= today;
  return (
    <div className="border-t pt-3">
      <p className="text-[15px] leading-[21px]">{breakText(current, today)}</p>
      {weeksPassed(current, today) > 0 && (
        <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">
          Ending it makes this week count again and can't be undone.
        </p>
      )}
      {error && <p role="alert" className="mt-1 text-sm leading-5 text-muted-foreground">{breakErrorText(error)}</p>}
      <div className="-mx-3 flex flex-wrap">
        {breakLengths(current, today).length > 1 && (
          <Button type="button" variant="link" className="h-11 px-3" disabled={busy} onClick={onChangeLength}>Change length</Button>
        )}
        <Button type="button" variant="ghost" className="h-11 px-3 text-muted-foreground" disabled={busy} onClick={() => submit(onCancel)}>
          {running ? "End break" : "Cancel break"}
        </Button>
      </div>
    </div>
  );
}

/** Mounted anew each time the sheet opens, so it always starts with the goal. */
function GoalSheetContent({ goal, today, onSave, onRemove, onPlanBreak, onChangeBreak, onCancelBreak, saving, onSaving, returnFocus }) {
  const [view, setView] = useState("goal"); // 'goal' | 'plan' | 'length'
  const title = useRef(null);
  const moveFocus = useRef(false);
  const go = (next) => {
    moveFocus.current = true; // the button that was pressed is gone after this
    setView(next);
  };
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    title.current?.focus();
  }, [view]);

  const hasGoal = goal.days_per_week !== null;
  const ending = goal.pending?.days_per_week === null;
  const current = goal.break;
  const planning = view === "plan";
  const changing = view === "length" && current;

  let heading = GOAL_QUESTION;
  let description = hasGoal ? "Pick something you can keep." : setupText(goal.suggested_days_per_week);
  if (planning || changing) {
    heading = planning ? "Plan a break" : "Change length";
    description = "Break weeks are skipped. They don't count for or against your streak.";
  }

  return (
    <SheetContent
      title={heading}
      subtitle={description}
      titleRef={title}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        returnFocus();
      }}
    >
      {planning || changing ? (
        <BreakForm
          today={today}
          current={planning ? null : current}
          lengths={breakLengths(planning ? null : current, today)}
          onSave={planning ? onPlanBreak : (_, weeks) => onChangeBreak(current.id, weeks)}
          onSaving={onSaving}
          onBack={() => go("goal")}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <HabitGoalPicker
            initial={goal.pending?.days_per_week ?? goal.days_per_week ?? goal.suggested_days_per_week}
            onSave={onSave}
            onRemove={hasGoal && !ending ? onRemove : undefined}
            onSaving={onSaving}
            disabled={saving}
            Actions={SheetPinnedFooter}
          />
          {current && (
            <CurrentBreak
              current={current} today={today} disabled={saving} onSaving={onSaving}
              onChangeLength={() => go("length")} onCancel={() => onCancelBreak(current.id)}
            />
          )}
          {!current && hasGoal && (
            <Button
              type="button" variant="link" disabled={saving} onClick={() => go("plan")}
              className="-my-2 h-11 justify-self-center px-3 text-muted-foreground"
            >
              Taking time off?
            </Button>
          )}
        </div>
      )}
    </SheetContent>
  );
}

/** Change the Habit Goal, or plan, change and end a Break, in a bottom sheet. `returnFocus()` runs once it has closed. */
export default function HabitGoalDialog({ open, onOpenChange, returnFocus, ...body }) {
  const [saving, setSaving] = useState(false);
  const [opened, setOpened] = useState({ open, times: 0 }); // a new key on each opening starts on the goal again
  if (open !== opened.open) setOpened({ open, times: opened.times + (open ? 1 : 0) });
  return (
    // Stays open while saving, so a failed save is always seen
    <Sheet open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      {body.goal && (
        <GoalSheetContent key={opened.times} {...body} returnFocus={returnFocus} saving={saving} onSaving={setSaving} />
      )}
    </Sheet>
  );
}

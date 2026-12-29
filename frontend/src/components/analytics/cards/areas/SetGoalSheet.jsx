// The four Set Goal levels of one muscle group; a tap applies and closes.
import { Check } from "lucide-react";
import { SET_GOAL_LEVELS } from "../../../../utils/setGoals";
import { Sheet, SheetContent } from "../../../ui/sheet";

export default function SetGoalSheet({ group, open, onOpenChange, onChoose }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={`Set goal for ${group.muscle_group}`}>
        <ul className="divide-y">
          {SET_GOAL_LEVELS.map(({ level, name, goal, hint }) => {
            const current = level === group.level;
            return (
              <li key={level}>
                <button
                  type="button"
                  aria-pressed={current}
                  onClick={() => onChoose(level)}
                  className="flex min-h-[64px] w-full items-center gap-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold">{name}</span>{" "}
                      {goal && <span className="text-sm tabular-nums text-muted-foreground">{goal} a week</span>}
                    </span>{" "}
                    <span className="block text-[13px] leading-[18px] text-muted-foreground">
                      {hint}{current && group.suggested && " · Suggested"}
                    </span>
                  </span>
                  <span aria-hidden="true" className="w-5 shrink-0">{current && <Check className="h-5 w-5 text-primary" />}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

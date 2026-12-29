// The muscle groups, what to train first on top: a ring with the sets of the last 7 days, and when it was last trained.
import { cn } from "../../../../lib/utils";
import { ringTextClass } from "../../../../utils/ringText";
import { areaName, areaRowLabel, lastTrainedText } from "../../../../utils/setGoals";
import { ProgressRing } from "../../../ui/progress-ring";

export default function AreaRows({ groups, selected, onPick }) {
  return (
    <ul aria-label="Muscle groups" className="min-w-0 flex-[1_1_8.75rem]">
      {groups.map((group) => {
        const on = group.muscle_group === selected;
        return (
          <li key={group.muscle_group}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={areaRowLabel(group)}
              onClick={() => onPick(group.muscle_group)}
              className={cn(
                "flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on && "bg-muted"
              )}
            >
              <span className="relative grid h-[2.375rem] w-[2.375rem] shrink-0 place-items-center font-semibold tabular-nums">
                <ProgressRing
                  done={group.goal ? group.recent_sets : 0}
                  target={group.goal ?? 1}
                  strokeWidth="8"
                  className={cn("absolute inset-0 h-full w-full", on && "[&_circle:first-child]:stroke-muted-foreground/25")}
                />
                <span className={cn("relative leading-none", ringTextClass(group.recent_sets))}>{group.recent_sets}</span>
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-5">{areaName(group)}</span>
                <span className="block text-[13px] leading-[18px] text-muted-foreground">{lastTrainedText(group)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

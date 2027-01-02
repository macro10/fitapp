// The selected muscle group: where it stands, its Set Goal, and the ways on.
import { useRef } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "../../../../lib/utils";
import { areaName, areaSummary, areaTitle, setGoalText } from "../../../../utils/setGoals";
import { StartAreaButton } from "../../../areas/StartAreaButton";
import { Button, buttonVariants } from "../../../ui/button";

const TITLE = "text-2xl font-bold leading-[1.2] tracking-tight [overflow-wrap:anywhere]";
const SUMMARY = "mt-1 text-[15px] leading-[22px] tabular-nums text-muted-foreground";
const summaryOf = (group, named) => `${named ? `${areaName(group)}: ` : ""}${areaSummary(group)}`;
// The longest words there can be, without and with "All goals met".
const LONGEST = [
  ["Shoulders, 13.5 sets to go", "88.5 of 14 sets, last done 888 days ago"],
  ["All goals met", "Shoulders: 88.5 of 14 sets, last done 888 days ago"],
];
const RESERVED = "before:content-[attr(data-text)]"; // drawn by CSS, so it is no second text to find or read out

/**
 * `allMet`: says so in place of the group's title; `failed`: { group, level } that could not be saved, shown in the
 * Set goal row so that nothing moves.
 */
export default function AreaInfo({ group, nextArea, allMet, failed, onOpenGoal, onLevel }) {
  const goalButton = useRef(null);
  const retry = () => {
    goalButton.current.focus(); // the Retry button goes away
    onLevel(failed.group, failed.level);
  };
  return (
    <div className="border-t p-5">
      {/* The longest words lie unseen in the same grid cell: always as tall, also while loading. */}
      <div className="grid [&>*]:col-start-1 [&>*]:row-start-1 [&>*]:min-w-0">
        <div aria-live="polite">
          <h3 className={TITLE}>{allMet ? "All goals met" : areaTitle(group, nextArea)}</h3>
          <p className={SUMMARY}>{summaryOf(group, allMet)}</p>
        </div>
        {LONGEST.map(([title, summary]) => (
          <div key={title} aria-hidden="true" className="invisible">
            <div className={cn(TITLE, RESERVED)} data-text={title} />
            <div className={cn(SUMMARY, RESERVED)} data-text={summary} />
          </div>
        ))}
      </div>
      <div className="relative my-3 flex flex-wrap items-center gap-x-2">
        <button
          ref={goalButton}
          type="button"
          aria-haspopup="dialog"
          onClick={onOpenGoal}
          className="flex min-h-[48px] min-w-0 flex-[1_1_10.5rem] flex-wrap items-center justify-between gap-x-3 rounded-md text-left text-[15px] leading-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className={failed ? "sr-only" : "text-muted-foreground"}>Set goal</span>{" "}
          <span className="min-w-0">
            <span className="flex items-center gap-1 font-medium tabular-nums">
              {setGoalText(group)}
              <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
            </span>
            {failed && (
              <span aria-hidden="true" className="block text-[13px] leading-[18px] text-muted-foreground">
                Couldn't save {failed.group === group.muscle_group ? "your set" : failed.group} goal
              </span>
            )}
          </span>
        </button>
        {failed && (
          <>
            {/* Apart from the button: an alert inside one is not announced */}
            <p role="alert" className="sr-only">Couldn't save your set goal for {failed.group}.</p>
            <Button variant="outline" className="h-11 px-3" onClick={retry}>Retry</Button>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {/* Soft green: the solid button of the page is the + in the tab row. Side by side, or stacked when the text is large. */}
        <StartAreaButton
          group={group.muscle_group}
          short
          className="min-h-[52px] w-auto flex-[999_1_7.5rem] bg-primary/[0.15] px-[8px] text-primary hover:bg-primary/25"
        />
        <Link
          to={`/areas/${group.muscle_group}`}
          aria-label={`${areaName(group)} progress`}
          className={cn(buttonVariants({ variant: "secondary" }), "h-auto min-h-[52px] max-w-full flex-auto rounded-xl px-[16px] text-base font-semibold")}
        >
          Progress
        </Link>
      </div>
    </div>
  );
}

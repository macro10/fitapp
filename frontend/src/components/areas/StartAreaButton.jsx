// "Start a <group> workout" on the Area page, "Train <group>" on the Areas card; with a workout in progress it adds to that one.
import { useNav } from "../../contexts/NavigationContext";
import { useResumableDraft } from "../../hooks/useResumableDraft";
import { latestResumableDraft } from "../../utils/workoutDrafts";
import { cn } from "../../lib/utils";
import { START_WORKOUT_PATH } from "../ui/BottomNav";
import { Button } from "../ui/button";

/** Opens the selector filtered to the group, for the workout in progress (the resume bar's) if there is one. `short`: "Train legs". */
export function StartAreaButton({ group, short = false, className }) {
  const nav = useNav();
  const draft = useResumableDraft();
  const open = () => {
    const current = latestResumableDraft(); // it may have been finished in another tab just now
    nav.go(`${START_WORKOUT_PATH}?${current ? `draft=${encodeURIComponent(current.id)}&` : ""}group=${group}`);
  };
  const label = short
    ? `${draft ? "Add" : "Train"} ${group}`
    : (draft ? `Add ${group} exercises` : `Start ${group === "arms" ? "an" : "a"} ${group} workout`);
  return (
    <Button className={cn("h-auto min-h-[48px] w-full whitespace-normal rounded-xl py-2 font-semibold",
      short ? "text-base" : "text-[length:min(1rem,5.5vw)]", className)} onClick={open}>
      {label}
    </Button>
  );
}

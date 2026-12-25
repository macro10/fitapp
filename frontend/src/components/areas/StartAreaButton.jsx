// "Start a <group> workout" on the Area page; with a workout in progress it adds to that one.
import { useNav } from "../../contexts/NavigationContext";
import { useResumableDraft } from "../../hooks/useResumableDraft";
import { latestResumableDraft } from "../../utils/workoutDrafts";
import { START_WORKOUT_PATH } from "../ui/BottomNav";
import { Button } from "../ui/button";

/** Opens the selector filtered to the group, for the workout in progress (the resume bar's) if there is one. */
export function StartAreaButton({ group }) {
  const nav = useNav();
  const draft = useResumableDraft();
  const open = () => {
    const current = latestResumableDraft(); // it may have been finished in another tab just now
    nav.go(`${START_WORKOUT_PATH}?${current ? `draft=${encodeURIComponent(current.id)}&` : ""}group=${group}`);
  };
  return (
    <Button className="h-auto min-h-[48px] w-full whitespace-normal rounded-xl py-2 text-base font-semibold" onClick={open}>
      {draft ? `Add ${group} exercises` : `Start ${group === "arms" ? "an" : "a"} ${group} workout`}
    </Button>
  );
}

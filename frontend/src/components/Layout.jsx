import { Outlet, useLocation } from "react-router-dom";
import { BottomNav } from "./ui/BottomNav";
import { ResumeBar } from "./ResumeBar";
import { useResumableDraft } from "../hooks/useResumableDraft";
import { cn } from "../lib/utils";

export default function Layout() {
  const resumable = useResumableDraft();
  // Home lists drafts itself (DraftWorkoutList), so it shows no second Resume entry
  const draft = useLocation().pathname === "/" ? null : resumable;
  return (
    // bottom chrome = [resume bar (3.25rem)] + start bar (3.75rem, 3.5rem under the bar) + nav (4rem) + breathing room
    <div
      className={cn(
        "min-h-screen pt-[env(safe-area-inset-top,0px)]",
        draft
          ? "pb-[calc(11.5rem+env(safe-area-inset-bottom,0px))]"
          : "pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]"
      )}
    >
      <Outlet />
      <BottomNav top={draft ? <ResumeBar draft={draft} /> : null} />
    </div>
  );
}

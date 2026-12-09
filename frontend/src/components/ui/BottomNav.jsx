import { Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "../../lib/utils";
import { HomeIcon, BarChart2Icon, PlusIcon, UsersIcon } from "lucide-react";
import { Button } from "./button";
import { useRef } from "react";
import { useToastOffset } from "../../hooks/useToastOffset";

export const START_WORKOUT_PATH = "/workout/exercise-selector";

/**
 * Fixed bottom chrome: optional `top` slot (the resume bar), a full-width "Start workout"
 * bar, then the Home / Progress / Friends tabs. Layout pads the page by the chrome's height, so nothing overlaps.
 */
export function BottomNav({ top = null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const ref = useRef(null);
  useToastOffset(ref);

  const tab = (to, Icon, label) => (
    <Link
      to={to}
      aria-current={location.pathname === to ? "page" : undefined}
      className={cn(
        "flex h-full flex-col items-center justify-center gap-1 transition-colors",
        location.pathname === to ? "text-primary" : "text-muted-foreground"
      )}
    >
      <Icon className="h-6 w-6" />
      <span className="text-xs font-medium">{label}</span>
    </Link>
  );

  return (
    <div ref={ref} className="fixed bottom-0 left-0 right-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom,0px)]">
      {top && <div className="container mx-auto max-w-3xl px-4 pt-2">{top}</div>}
      <div className={cn("container mx-auto max-w-3xl px-4", top ? "pt-2" : "pt-3")}>
        <Button className="h-12 w-full rounded-xl text-base" onClick={() => navigate(START_WORKOUT_PATH)}>
          <PlusIcon className="mr-1 h-5 w-5" />
          Start workout
        </Button>
      </div>
      <nav className="container mx-auto grid h-16 max-w-3xl grid-cols-3 px-4">
        {tab("/", HomeIcon, "Home")}
        {tab("/analytics", BarChart2Icon, "Progress")}
        {tab("/friends", UsersIcon, "Friends")}
      </nav>
    </div>
  );
}

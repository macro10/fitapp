import { Link, useLocation } from "react-router-dom";
import { cn } from "../../lib/utils";
import { HomeIcon, BarChart2Icon, PlusIcon, UsersIcon } from "lucide-react";
import { Button } from "./button";
import { useRef } from "react";
import { useToastOffset } from "../../hooks/useToastOffset";
import { useSocialBadge } from "../../hooks/useSocialBadge";
import { HOME_PATH, PROGRESS_PATH, FRIENDS_TAB_PATH } from "../../constants/tabs";
import { tabOf, useTabScreen, useBack, useNav } from "../../contexts/NavigationContext";

export const START_WORKOUT_PATH = "/workout/exercise-selector";

const scrollToTop = () => {
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
};

/**
 * Fixed bottom chrome: optional `top` slot (the resume bar), then one row: the Home / Progress /
 * Friends tabs and a round + ("Start workout"). Home is their root: the other two share one history entry above it
 * (`state.fromHome`), so back from either goes Home. Another tab opens its last screen (`state.tab`: shown where it was left); tapping the current tab goes to its root, or scrolls to the top there. Layout pads the page by the chrome's height, so nothing overlaps.
 */
export function BottomNav({ top = null }) {
  const location = useLocation();
  const nav = useNav();
  const goBackHome = useBack(HOME_PATH, { slide: false });
  const ref = useRef(null);
  useToastOffset(ref);
  const friendsCount = useSocialBadge(location.pathname);

  const lastScreens = { [HOME_PATH]: useTabScreen(HOME_PATH), [PROGRESS_PATH]: useTabScreen(PROGRESS_PATH), [FRIENDS_TAB_PATH]: useTabScreen(FRIENDS_TAB_PATH) };
  const currentTab = tabOf(location.pathname);
  const onHome = location.pathname === HOME_PATH;
  const fromHome = onHome || !!location.state?.fromHome;

  const onTabClick = (event, to) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return; // opens elsewhere
    if (to === location.pathname) {
      event.preventDefault();
      scrollToTop();
    } else if (to === HOME_PATH && fromHome) {
      event.preventDefault();
      goBackHome();
    }
  };

  const tab = (to, Icon, label, count = 0) => (
    <Link
      to={currentTab === to ? to : lastScreens[to]}
      replace={!onHome}
      state={to === HOME_PATH ? { tab: true } : { fromHome, tab: true }}
      onClick={(event) => onTabClick(event, to)}
      aria-label={count > 0 ? `${label}, ${count} new` : undefined}
      aria-current={location.pathname === to ? "page" : undefined}
      className={cn(
        "flex h-full flex-col items-center justify-center gap-1 transition-colors",
        location.pathname === to ? "text-primary" : "text-muted-foreground"
      )}
    >
      <span className="relative">
        <Icon className="h-6 w-6" />
        {count > 0 && (
          <span
            aria-hidden="true"
            data-testid={`${label.toLowerCase()}-badge`}
            className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[hsl(var(--destructive))] px-1 text-[10px] font-semibold leading-none text-destructive-foreground"
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </span>
      {/* capped by the screen's width: "Progress" fits its quarter of 320 px at 200% text */}
      <span className="text-[length:min(0.75rem,5vw)] font-medium leading-tight">{label}</span>
    </Link>
  );

  return (
    <div ref={ref} className="fixed inset-x-column bottom-0 z-30 border-t bg-background pb-[env(safe-area-inset-bottom,0px)]">
      {top && <div className="container mx-auto max-w-3xl px-4 pt-2">{top}</div>}
      <nav className="container mx-auto grid h-16 max-w-3xl grid-cols-4 items-center px-[12px]">
        {tab(HOME_PATH, HomeIcon, "Home")}
        {tab(PROGRESS_PATH, BarChart2Icon, "Progress")}
        {tab(FRIENDS_TAB_PATH, UsersIcon, "Friends", friendsCount)}
        <Button
          size="icon"
          aria-label="Start workout"
          className="h-[52px] w-[52px] justify-self-center rounded-[18px]"
          onClick={() => nav.go(START_WORKOUT_PATH)}
        >
          <PlusIcon aria-hidden="true" className="h-[24px] w-[24px]" strokeWidth={2.6} />
        </Button>
      </nav>
    </div>
  );
}

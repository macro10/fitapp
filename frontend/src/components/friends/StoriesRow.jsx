import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/utils";
import { toDateKey } from "../../utils/bodyWeight";
import { parseDay } from "../../utils/formatDate";
import { relativeDay } from "../../utils/workoutWeeks";
import { Skeleton } from "../ui/skeleton";
import { UserAvatar } from "../ui/user-avatar";
import { friendPath } from "./PersonName";

const ROW = "no-scrollbar -mx-4 mb-4 flex gap-3.5 overflow-x-auto px-4 py-1";
const PICTURE = "h-[min(4.25rem,84px)] w-[min(4.25rem,84px)]"; // 68px; larger text grows it only a little
const PERSON = "block w-[min(4.25rem,84px)] rounded-xl text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const NAME = "mt-1 block truncate text-[0.8125rem] leading-5";

/** "trained today, new", "last trained Monday" */
function trainedText({ is_self, fresh, unseen, latest_day }) {
  if (!latest_day) return "hasn't trained yet";
  const today = toDateKey();
  const label = relativeDay(latest_day > today ? today : latest_day); // a friend can be a day ahead
  let day = label;
  if (["Today", "Yesterday"].includes(label)) day = label.toLowerCase();
  else if (/^[A-Za-z]{3}$/.test(label)) day = parseDay(latest_day).toLocaleDateString("en-US", { weekday: "long" }); // "Mon"
  if (!fresh) return `last trained ${day}`;
  return `trained ${day}${unseen && !is_self ? ", new" : ""}`;
}

function Person({ person, onOpen }) {
  const { user, is_self, fresh, unseen } = person;
  const dimmed = !fresh && !is_self;
  const name = is_self ? "You" : user.username;
  const ring = is_self || !fresh ? "border-transparent" : unseen ? "border-primary" : "border-muted-foreground/40";
  const content = (
    <>
      <span data-testid="story-picture" className={cn("block rounded-full border-[2.5px] p-[2.5px]", PICTURE, ring)}>
        <UserAvatar user={user} className={cn("h-full w-full text-[min(1.25rem,25px)]", dimmed && "opacity-50")} />
      </span>
      <span className={cn(NAME, dimmed && "text-muted-foreground")}>{name}</span>
    </>
  );
  const label = `${name}, ${trainedText(person)}`;
  if (fresh) {
    return <button type="button" data-story-of={user.id} className={PERSON} aria-label={label} onClick={() => onOpen(user.id)}>{content}</button>;
  }
  if (is_self) return <div className={PERSON}>{content}</div>;
  return <Link to={friendPath(user.id)} className={PERSON} aria-label={label}>{content}</Link>;
}

/** As high as the row. `empty`: nothing to see, only the space. */
function Space({ empty }) {
  return (
    <div aria-hidden="true" data-testid="stories-space" className={cn(ROW, "overflow-x-hidden", empty && "invisible")}>
      {[1, 2, 3, 4, 5].map((n) => (
        <div key={n} className="shrink-0">
          <Skeleton className={cn("rounded-full", PICTURE)} />
          <span className={NAME}>&nbsp;</span>
        </div>
      ))}
    </div>
  );
}

const SETTLE_MS = 500; // a tap's click and a scroll that rolls on come within this

/** Props for the row that call `hold(true)` while it is touched or scrolled, and `hold(false)` shortly after. */
function useHold(hold) {
  const down = useRef(false);
  const timer = useRef(null);
  useEffect(() => () => {
    clearTimeout(timer.current);
    hold?.(false);
  }, [hold]);
  const touched = (isDown) => {
    down.current = isDown;
    clearTimeout(timer.current);
    hold?.(true);
    if (!isDown) timer.current = setTimeout(() => hold?.(false), SETTLE_MS);
  };
  const press = () => touched(true);
  const release = () => { if (down.current) touched(false); };
  return {
    onTouchStart: press, onTouchEnd: release, onTouchCancel: release,
    onMouseDown: press, onMouseUp: release, onMouseLeave: release,
    onScroll: () => touched(down.current),
  };
}

/**
 * You and your friends above the Feed: who trained in the last day opens their story (`onOpen(userId)`), the others
 * their page. `stories`: from useStories. `hasFriends`: as the Feed knows it, undefined while it loads; without friends the row never comes.
 * `late`: the Feed is on screen, so a row that turns out not to be there leaves its space until the next visit.
 */
export default function StoriesRow({ stories: { people, status, hold }, hasFriends, late, onOpen }) {
  const holding = useHold(hold);
  const hadRow = useRef(false);
  const keepsSpace = useRef(null); // decided when the row goes
  const gone = status === "error" || hasFriends === false || (status === "ready" && people.every((p) => p.is_self));
  if (!gone) {
    hadRow.current = true;
    keepsSpace.current = null;
  } else if (keepsSpace.current === null) {
    // On purpose: an answer that fails late keeps its empty space for the whole visit, so that nothing jumps
    keepsSpace.current = !!late && hadRow.current;
  }

  if (gone) return keepsSpace.current ? <Space empty /> : null;
  if (status === "loading") return <Space />;
  return (
    <ul aria-label="Who trained" className={ROW} {...holding}>
      {people.map((p) => <li key={p.user.id} className="shrink-0"><Person person={p} onOpen={onOpen} /></li>)}
    </ul>
  );
}

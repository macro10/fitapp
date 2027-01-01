// A person's story over the whole screen: one slide at a time, moved on by the viewer only (no timer).
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useNav, useScreenState } from "../../contexts/NavigationContext";
import { usePreferences, useWeightUnit } from "../../contexts/PreferencesContext";
import { cn } from "../../lib/utils";
import { postTime } from "../../utils/feedPost";
import { whoseWorkout } from "../../utils/reactions";
import { storySlides } from "../../utils/storySlides";
import MiniBodyMap from "../analytics/charts/MiniBodyMap";
import { Dialog, DialogFullScreen, DialogTitle } from "../ui/dialog";
import PrMark from "../ui/pr-mark";
import { UserAvatar } from "../ui/user-avatar";
import { CommentsSheet } from "./CommentsSheet";
import { REACTIONS, useReactions } from "./Reactions";

const SWIPE_PX = 80;
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white";

/**
 * The open story as a step in the history of this page, so that the phone's back closes it, and its comments as a step after
 * that, so that back closes them first. `storyOf`: a user id or null; `commentsOf`: a workout id or null.
 */
export function useStoryStep() {
  const nav = useNav();
  const { pathname, search, state } = useLocation();
  const storyOf = state?.story ?? null;
  const commentsOf = state?.comments ?? null;
  const open = useCallback((userId) => nav.go(pathname + search, { state: { story: userId } }), [nav, pathname, search]);
  const close = useCallback(() => nav.back({ slide: false, ...(commentsOf != null && { steps: 2 }) }), [nav, commentsOf]);
  const openComments = (workoutId, userId) => nav.go(pathname + search, { state: { story: userId, comments: workoutId } });
  const closeComments = () => nav.back({ slide: false });
  return { storyOf, commentsOf, open, close, openComments, closeComments };
}

// vw and vh cap the large text, so that it fits at 200% and on a phone on its side
const bigSize = ({ length }) => {
  if (length <= 3) return "text-[length:min(7rem,30vw,32vh)]";
  return length <= 5 ? "text-[length:min(5rem,21vw,28vh)]" : "text-[length:min(3rem,13vw,20vh)]";
};
const TITLE = "font-bold leading-tight tracking-tight text-[length:min(2.25rem,10vw,16vh)]";
const TEXT = "text-[length:min(1.25rem,6vw)] leading-snug";

function Slide({ slide, gender }) {
  const { kind, item, big, rest } = slide;
  const map = kind === "trained" && gender && item.muscles?.main?.length > 0;
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex min-h-full min-w-0 flex-wrap content-center items-center gap-x-10 gap-y-5 px-[min(1.5rem,7vw)] py-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95",
        kind === "trained" && "justify-center text-center"
      )}
    >
      <div className="min-w-0 max-w-full break-words">
        {kind === "record" && (
          <>
            <div className="mb-4 flex"><PrMark iconClassName="h-11 w-11" /></div>
            <p className={big ? cn("mb-2 font-semibold", TEXT) : TITLE}>{slide.lift}</p>
          </>
        )}
        {big && <p data-testid="story-value" className={cn("font-extrabold tracking-tighter num", bigSize(big), "leading-[0.95]")}>{big}</p>}
        {rest && <p className="mt-2 text-[length:min(1.75rem,8vw)] font-semibold leading-tight num">{rest}</p>}
        {kind === "record" ? (
          <p className={cn("mt-4 font-semibold text-primary num", TEXT)}>{slide.note}</p>
        ) : (
          <>
            <p className={big ? cn("mt-5 font-medium", TEXT) : TITLE}>{slide.title}</p>
            {slide.sets && <p className={cn("mt-1 font-medium num", TEXT)}>{slide.sets}</p>}
            {!map && slide.trained && (
              <p data-testid="story-muscles" className="mt-5 text-[length:min(1.75rem,8vw)] font-semibold leading-tight text-primary">{slide.trained}</p>
            )}
          </>
        )}
      </div>
      {map && <MiniBodyMap gender={gender} muscles={item.muscles} className="h-auto max-h-[max(50vh,12rem)] w-[min(21rem,86vw)] min-w-0" />}
    </div>
  );
}

const counted = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** Opens the comments. None for an older server, which sends no count. */
function CommentsButton({ item, onComment, children }) {
  if (item.comment_count === undefined) return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={({ currentTarget }) => {
        currentTarget.focus({ preventScroll: true }); // Safari doesn't on a tap, and the sheet gives the focus back to it
        onComment(item.workout_id);
      }}
      className={cn("min-h-[52px] min-w-0 flex-1 rounded-full bg-white/10 px-[min(1.25rem,6vw)] py-2 text-left text-[length:min(1rem,5vw)] leading-tight num", FOCUS)}
    >
      {children}
    </button>
  );
}

// Past 125% text the counts take a line of their own above the button; fixed px gaps leave the room to the words
const ABOVE = "clamp(0px, (1rem - 20px) * 999, 100%)";
const COUNTS = "text-[length:min(1rem,5vw)] leading-[1.75]";
const OWN_COUNT = "text-[length:min(0.8125rem,4vw)] leading-snug";

/** The comments button with the counts beside or, for large text, above it. */
function CommentsAndCounts({ counts, countClassName = COUNTS, ...button }) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap-reverse items-center gap-x-[12px] gap-y-[6px]">
      <CommentsButton {...button} />
      {counts.length > 0 && (
        <div data-testid="story-counts" style={{ minWidth: ABOVE }} className="ml-auto shrink-0 text-right text-muted-foreground num">
          {counts.map((count) => <p key={count} className={countClassName}>{count}</p>)}
        </div>
      )}
    </div>
  );
}

/** Under the viewer's own slide. */
function OwnActions({ item, onComment }) {
  return (
    <CommentsAndCounts
      item={item} onComment={onComment} countClassName={OWN_COUNT}
      counts={item.kudos_count > 0 ? [counted(item.kudos_count, "reaction")] : []}
    >
      {item.comment_count > 0 ? counted(item.comment_count, "comment") : "No comments yet"}
    </CommentsAndCounts>
  );
}

/** Under a friend's slide. Tap: Fire, or takes back whichever the viewer gave, as in the Feed. */
function FriendActions({ item, onGone, onComment }) {
  const { mine, error, tap } = useReactions(item.workout_id, item, { onGone });
  const given = REACTIONS.find(({ kind }) => kind === mine);
  const { Icon } = given ?? REACTIONS.find(({ kind }) => kind === "fire");
  const whose = whoseWorkout(item);
  const counts = [
    item.kudos_count > 0 && counted(item.kudos_count, "reaction"),
    item.comment_count > 0 && counted(item.comment_count, "comment"),
  ].filter(Boolean);
  // Beside the button, also when the counts are above it
  const besideButton = counts.length > 0 ? { marginTop: `clamp(0px, (1rem - 20px) * 999, ${counts.length} * 8.75vw + 6px)` } : undefined;
  return (
    <>
      {error && <p role="alert" className="w-full text-center text-sm">Couldn't send your reaction. Try again.</p>}
      <CommentsAndCounts item={item} onComment={onComment} counts={counts}>Say something nice</CommentsAndCounts>
      <button
        type="button"
        aria-pressed={!!given}
        aria-label={given ? `${given.name}, your reaction to ${whose}` : `React to ${whose}`}
        onClick={() => tap(mine || "fire")}
        style={besideButton}
        className={cn("ml-auto flex h-[52px] w-[52px] shrink-0 touch-manipulation items-center justify-center rounded-full bg-white/10", given && "text-primary", FOCUS)}
      >
        <Icon className={cn("h-[26px] w-[26px]", given && "fill-current")} aria-hidden="true" />
      </button>
    </>
  );
}

const viewOf = (person) =>
  (person?.fresh && person.items?.length ? { user: person.user, isSelf: person.is_self, latestId: person.latest_id, items: person.items, index: 0 } : null);

/**
 * `userId`: whose story opens first (after a reload or a way back: whose was shown); `stories`: from useStories. What a person's story holds is fixed when it starts, so a refresh
 * changes no slide under the finger; only its reactions and comments follow.
 */
export default function StoryViewer({ userId, stories, onClose }) {
  const { people, markSeen, reload } = stories;
  const unit = useWeightUnit();
  const { gender } = usePreferences();
  const { key: step } = useLocation();
  const [shown, setShown] = useScreenState("story", null); // { userId, slide } of this step
  const [view, setView] = useState(() => {
    const first = viewOf(people.find((p) => p.user.id === (shown?.userId ?? userId)));
    const at = first && shown ? storySlides(first.items, unit).findIndex(({ key }) => key === shown.slide) : 0;
    return first && { ...first, index: Math.max(at, 0) };
  });
  const firstId = useRef(view?.user.id);
  const { commentsOf, openComments, closeComments } = useStoryStep();
  const lastComments = useRef(null);
  // Comments open from the start (a reload, a way back) come after the story: two dialogs mounted at once hide each other
  const [storyUp, setStoryUp] = useState(false);
  useEffect(() => setStoryUp(true), []);
  const visited = useRef(new Set([userId, view?.user.id]));
  const content = useRef(null);
  const scroller = useRef(null);
  const touch = useRef(null);
  const swiped = useRef(false); // the click that can follow a swipe is none

  const shownId = view?.user.id;
  const latestId = view?.latestId;
  const marked = useRef(null);
  useEffect(() => {
    if (shownId == null) onClose(); // a story that is over, e.g. after the page was loaded again
    else if (marked.current !== shownId) {
      marked.current = shownId;
      markSeen(shownId, latestId);
    }
  }, [shownId, latestId, markSeen, onClose]);

  const slides = view ? storySlides(view.items, unit) : [];
  const slide = slides[view?.index];
  const slideKey = slide?.key;
  useEffect(() => { // for each step: the comments are one of their own
    if (shownId != null && slideKey) setShown({ userId: shownId, slide: slideKey });
  }, [step, shownId, slideKey, setShown]);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [slideKey]);

  const nextPerson = () => {
    const at = people.findIndex((p) => p.user.id === shownId);
    const friend = [...people.slice(at + 1), ...people.slice(0, at + 1)]
      .find((p) => p.unseen && !p.is_self && p.items?.length && !visited.current.has(p.user.id));
    if (!friend) return onClose();
    visited.current.add(friend.user.id);
    return setView(viewOf(friend));
  };
  const move = (by) => {
    if (swiped.current) return;
    const index = view.index + by;
    if (index >= slides.length) nextPerson();
    else if (index >= 0) setView({ ...view, index });
  };
  const gone = (workoutId) => {
    if (!view?.items.some((i) => i.workout_id === workoutId)) return;
    const items = view.items.filter((i) => i.workout_id !== workoutId);
    const index = slides.slice(0, view.index).filter((s) => s.item.workout_id !== workoutId).length;
    if (index < storySlides(items, unit).length) setView({ ...view, items, index });
    else nextPerson();
    reload();
  };
  const latestGone = useRef(gone); // the answer can come after other slides
  latestGone.current = gone;
  const onGone = useCallback((workoutId) => latestGone.current(workoutId), []);

  if (!slide) return null;
  const { user, isSelf, index } = view;
  const item = people.flatMap((p) => p.items ?? []).find((i) => i.workout_id === slide.item.workout_id) ?? slide.item;
  const ago = postTime(item);
  const whose = isSelf ? "Your story" : `${user.username}'s story`;
  const startsNext = index === 0 && user.id !== firstId.current; // the first one's name is read with the dialog
  const comment = (workoutId) => openComments(workoutId, user.id);
  if (commentsOf != null) lastComments.current = commentsOf; // kept while the sheet slides out
  const sheetOf = lastComments.current;

  const onTouchStart = ({ touches }) => {
    swiped.current = false;
    touch.current = touches.length === 1 && !(scroller.current?.scrollTop > 0)
      ? { x: touches[0].clientX, y: touches[0].clientY } : null;
  };
  const onTouchEnd = ({ changedTouches }) => {
    if (!touch.current) return;
    const down = changedTouches[0].clientY - touch.current.y;
    const aside = Math.abs(changedTouches[0].clientX - touch.current.x);
    touch.current = null;
    if (down < SWIPE_PX || down < aside * 1.5) return;
    swiped.current = true;
    onClose();
  };

  return (
    <Dialog open withinPath onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogFullScreen
        ref={content}
        tabIndex={-1}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          content.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document.querySelector(`[data-story-of="${userId}"]`)?.focus({ preventScroll: true });
        }}
        onKeyDown={({ key }) => {
          swiped.current = false;
          if (key === "ArrowRight") move(1);
          if (key === "ArrowLeft") move(-1);
        }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => { touch.current = null; }}
        className="dark flex flex-col bg-[hsl(160_45%_14%)] text-foreground"
      >
        <DialogTitle className="sr-only">{whose}</DialogTitle>
        <p role="status" className="sr-only">{`${startsNext ? `${whose}, ` : ""}${index + 1} of ${slides.length}. ${slide.spoken}`}</p>
        <div aria-hidden="true" className="flex shrink-0 gap-1 px-3 pt-3">
          {slides.map(({ key }, i) => (
            <span key={key} data-testid="story-bar" className={cn("h-[3px] flex-1 rounded-full", i <= index ? "bg-white" : "bg-white/30")} />
          ))}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-[12px] px-[12px] py-2">
          <div data-testid="story-who" className="flex min-w-0 items-center gap-[8px] rounded-full bg-black/40 py-1 pl-[4px] pr-[14px]">
            <UserAvatar user={user} className="h-[36px] w-[36px] shrink-0 text-[13px]" />
            <p className="flex min-w-0 text-[length:min(0.9375rem,5vw)]">
              <span className="min-w-0 truncate font-semibold">{isSelf ? "You" : user.username}</span>
              {ago && <span className="shrink-0 whitespace-pre text-muted-foreground num">{` ${ago}`}</span>}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className={cn("flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full bg-black/40", FOCUS)}>
            <X className="h-[24px] w-[24px]" aria-hidden="true" />
          </button>
        </div>
        {/* The tap areas lie in what scrolls, so that large text can be scrolled through them */}
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="relative grid min-h-full touch-manipulation select-none">
            <Slide key={slide.key} slide={slide} gender={gender} />
            <button type="button" aria-label="Previous" aria-disabled={index === 0} onClick={() => move(-1)} className={cn("absolute inset-y-0 left-0 w-1/3", FOCUS)} />
            <button type="button" aria-label="Next" onClick={() => move(1)} className={cn("absolute inset-y-0 right-0 w-2/3", FOCUS)} />
          </div>
        </div>
        <div className="flex min-h-[76px] shrink-0 flex-wrap items-center gap-[12px] px-[16px] py-3">
          {isSelf
            ? <OwnActions item={item} onComment={comment} />
            : <FriendActions key={item.workout_id} item={item} onGone={onGone} onComment={comment} />}
        </div>
      </DialogFullScreen>
      {/* Not inside the story's content: its swipes and keys would move the story */}
      {storyUp && view.items.some((i) => i.workout_id === sheetOf) && (
        <CommentsSheet
          withinPath open={commentsOf != null} onOpenChange={(open) => { if (!open) closeComments(); }}
          workoutId={sheetOf} ownerId={user.id} isOwn={isSelf} start={isSelf ? "show" : "write"}
        />
      )}
    </Dialog>
  );
}

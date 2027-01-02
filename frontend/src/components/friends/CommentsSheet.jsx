// The comments on a workout as a sheet over the Feed or a friend's page. Nothing loads before it opens.
import { useLayoutEffect, useRef } from "react";
import { useKeyboardInset } from "../../hooks/useKeyboardInset";
import { Sheet, SheetContent } from "../ui/sheet";
import { CommentList } from "./CommentList";

const AIR = 8;
// Large text on a small screen: the heading's line and the space around it stop growing, so the list keeps its room
const ROOM = "pb-[calc(min(1.25rem,6.25vw)+env(safe-area-inset-bottom,0px))] [&_h2]:leading-[min(2rem,10vw)] [&>div:has(>h2)]:pb-[min(1rem,5vw)]";
const message = (text) => <p className="px-3 py-12 text-center text-sm text-muted-foreground">{text}</p>;

/** Scrolls `row` into view in `box`; of one that is taller, its top. */
function reveal(box, row) {
  const view = box.getBoundingClientRect();
  const { top, bottom } = row.getBoundingClientRect();
  if (top < view.top) box.scrollTop += top - view.top - AIR;
  else if (bottom > view.bottom) box.scrollTop += Math.min(bottom - view.bottom + AIR, top - view.top);
}

/** `start`: what gets the focus: "show" the title, "write" the field. `withinPath`: see ui/overlay-root. */
export function CommentsSheet({ open, onOpenChange, workoutId, ownerId, isOwn, start, withinPath }) {
  const titleRef = useRef(null);
  const boxRef = useRef(null);
  const shownRef = useRef(null);
  const keyboard = useKeyboardInset(open);

  // The field is always in view here: only the list scrolls
  const scrollTo = (element, latest, answered) => {
    const row = answered ?? latest ?? element;
    shownRef.current = row;
    if (boxRef.current?.contains(row)) reveal(boxRef.current, row);
  };

  // The keyboard made the list shorter
  useLayoutEffect(() => {
    const box = boxRef.current;
    const writing = document.activeElement?.tagName === "TEXTAREA";
    if (keyboard.inset > 0 && writing && box?.contains(shownRef.current)) reveal(box, shownRef.current);
  }, [keyboard.inset, keyboard.height]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} withinPath={withinPath}>
      <SheetContent
        title="Comments"
        titleRef={titleRef}
        onOpenAutoFocus={(event) => {
          // Only when the focus isn't in here yet: over a story, the story took it back from the list
          event.preventDefault();
          const field = start === "write" && event.currentTarget.querySelector("textarea");
          (field || titleRef.current)?.focus({ preventScroll: true });
        }}
        className={`h-[max(70dvh,22rem)] ${ROOM}`}
        style={keyboard.inset > 0 ? { bottom: keyboard.inset, maxHeight: keyboard.height - AIR } : undefined}
      >
        <CommentList
          workoutId={workoutId} ownerId={ownerId} isOwn={isOwn} start={start} scrollTo={scrollTo} headingRef={titleRef}
          linkPeople={false}
          empty={message(isOwn ? "No comments yet." : "No comments yet. Be the first.")}
          gone={message("Workout not available")}
        >
          {({ list, field }) => (
            <div className="flex h-full flex-col">
              <div ref={boxRef} data-testid="comments-scroll" className="-mx-5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-5">
                {list}
              </div>
              {/* pb: room for the field's focus ring, which the sheet would cut off */}
              <div className="shrink-0 pb-1">{field}</div>
            </div>
          )}
        </CommentList>
      </SheetContent>
    </Sheet>
  );
}

// Comments on a workout, on its page: read and written by whoever can see the workout, oldest first.
import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { showAboveKeyboard } from "../../utils/comments";
import { afterSlide } from "../../utils/pageMotion";
import { CommentList } from "./CommentList";

// Link state for the workout's page
export const OPEN_COMMENTS = { comments: "show" };

/** `ownerId`: whose workout it is; `isOwn`: the viewer's. */
export function CommentsSection({ workoutId, ownerId, isOwn = false }) {
  const sectionRef = useRef(null);
  const headingRef = useRef(null);

  // Opened from a notification or the activity list; not when coming back to this page, which is shown as it was left
  const { state } = useLocation();
  const opened = useNavigationType() === "PUSH" ? state?.comments : undefined;
  const openedRef = useRef(opened);
  useEffect(() => {
    if (openedRef.current !== "show") return undefined;
    // Only once the page has slid in: scrolling during the slide moves the page under the pictures
    return afterSlide(() => sectionRef.current?.scrollIntoView?.({ block: "start" }));
  }, []);

  return (
    <CommentList
      workoutId={workoutId} ownerId={ownerId} isOwn={isOwn}
      start={openedRef.current} scrollTo={showAboveKeyboard} headingRef={headingRef}
    >
      {({ list, field }) => (
        <section ref={sectionRef} aria-label="Comments" className="mt-4 scroll-mt-16 rounded-xl border bg-card px-3 py-2.5">
          <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold focus:outline-none">Comments</h2>
          {list}
          {field}
        </section>
      )}
    </CommentList>
  );
}

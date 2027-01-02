// The comments on a workout and the field to write one, for any place: the page or sheet around it decides where they
// go and what scrolls. Plain text only. They load by themselves, so the workout never waits for them.
import { useEffect, useRef, useState } from "react";
import { getComments } from "../../api";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { useKeptData, useKeptState } from "../../hooks/useKeptData";
import { useMinuteClock } from "../../hooks/useMinuteClock";
import { commentThreads } from "../../utils/comments";
import { CommentField, UNTOUCHED } from "./CommentField";
import { CommentRow } from "./CommentRow";
import { commentsKey, keepLoadedComments } from "../../utils/keptFriends";
import { getKept, startCheck } from "../../utils/keptPages";

/** The comments, or null when there are none to be had: not visible any more, or an older server. */
async function loadComments(workoutId) {
  const inTime = startCheck(commentsKey(workoutId));
  try {
    const comments = await getComments(workoutId);
    if (inTime()) keepLoadedComments(workoutId, comments); // not after a send, a delete or a logout
    return comments;
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

const NONE_YET = <p className="mt-1 text-sm text-muted-foreground">No comments yet.</p>;

/**
 * `ownerId`: whose workout it is; `isOwn`: the viewer's.
 * `start`: what gets the focus on mount: "show" the heading, "write" the field, null nothing.
 * `scrollTo(element, latest, answered)`: brings `element` into view, with `latest` (a comment, if given) over it if both
 * fit; `answered`: the comment being answered, if any.
 * `headingRef`: the heading around it, focused when the focused button goes away.
 * `linkPeople`: friends' names open their pages. `empty`: shown when there are no comments yet.
 * `children({ list, field })`: places the two; not called when there are no comments to be had: then it's `gone`.
 */
export function CommentList({
  workoutId, ownerId, isOwn = false, start = null, scrollTo, headingRef, linkPeople = true, empty = NONE_YET, gone = null, children,
}) {
  const { data: comments, status, reload } = useKeptData(commentsKey(workoutId), () => loadComments(workoutId));
  const [draft, setDraft] = useKeptState(`comment:${workoutId}`, UNTOUCHED);
  const now = useMinuteClock();
  const [said, setSaid] = useState("");
  const [sentReply, setSentReply] = useState(null); // its id, until it is scrolled to
  const atReply = useRef(false); // a sent reply is in view: the field doesn't scroll back until it is used again
  const listRef = useRef(null);
  const fieldRef = useRef(null);
  const latest = useRef({});
  latest.current = { draft, scrollTo, start, headingRef };

  const focusHeading = () => latest.current.headingRef?.current?.focus({ preventScroll: true });

  const showField = () => {
    if (atReply.current) return;
    const rows = listRef.current?.querySelectorAll("li"); // replies too
    const newest = rows?.[rows.length - 1];
    const { to } = latest.current.draft;
    const answered = to && listRef.current?.querySelector(`[data-comment="${to.id}"]`);
    if (answered) latest.current.scrollTo(fieldRef.current.form, newest, answered);
    else latest.current.scrollTo(fieldRef.current.form, newest);
  };
  const backToField = () => {
    atReply.current = false;
    showField();
  };

  useEffect(() => {
    if (latest.current.start === "write") fieldRef.current?.focus({ preventScroll: true });
    else if (latest.current.start === "show") focusHeading();
  }, []);

  useEffect(() => {
    if (draft.text) atReply.current = false;
  }, [draft.text]);

  // Comments that load or are sent push the field down
  const count = comments?.length;
  useEffect(() => {
    if (fieldRef.current && document.activeElement === fieldRef.current) showField();
  }, [count]);

  // A reply lands under its comment, which can be far from the field
  useEffect(() => {
    const row = sentReply !== null && listRef.current?.querySelector(`[data-comment="${sentReply}"]`);
    if (!row) return;
    setSentReply(null);
    if (atReply.current) latest.current.scrollTo(row);
  }, [comments, sentReply]);

  // The keyboard opening (or growing) while the field has the focus
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    let height = viewport.height;
    const onResize = () => {
      const shrank = viewport.height < height;
      height = viewport.height;
      const zoomed = viewport.scale > 1.01;
      if (shrank && !zoomed && fieldRef.current && document.activeElement === fieldRef.current) {
        atReply.current = false;
        showField();
      }
    };
    viewport.addEventListener("resize", onResize);
    return () => viewport.removeEventListener("resize", onResize);
  }, []);

  if (comments === null) return gone;

  const onDeleted = () => {
    setSaid("Comment deleted");
    focusHeading(); // its delete button is gone
    // It may have been the one being answered, or the one that is under
    const left = getKept(commentsKey(workoutId));
    setDraft((kept = UNTOUCHED) => (
      kept.to && left && !left.some((c) => c.id === kept.to.id) ? { ...kept, to: null } : kept
    ));
  };

  const onLikeGone = () => {
    setSaid("That comment is gone.");
    focusHeading(); // its heart goes
    reload();
  };

  const onSent = (comment, sent) => {
    if (getKept(commentsKey(workoutId)) === undefined) reload();
    const typed = latest.current.draft.text.trim();
    // Not when the next one is being typed already
    atReply.current = Boolean(comment.parent_id) && (!typed || typed === sent);
    if (atReply.current) setSentReply(comment.id);
  };

  const reply = ({ id, user }) => {
    atReply.current = false;
    const to = { id, username: user.username };
    setDraft((kept) => ({ ...UNTOUCHED, ...kept, to }));
    latest.current.draft = { ...latest.current.draft, to }; // the focus scrolls before the next render
    fieldRef.current?.focus({ preventScroll: true }); // in the tap itself, else iOS shows no keyboard
  };
  // Who may delete: the writer, and the workout's owner all of them
  const isMine = (comment) => comment.can_delete && (!isOwn || comment.user.id === ownerId);
  const row = (comment, more) => (
    <CommentRow
      key={comment.id} workoutId={workoutId} comment={comment} mine={isMine(comment)} now={now} linkPeople={linkPeople}
      onReply={reply} onDeleted={onDeleted} onLikeGone={onLikeGone} say={setSaid} {...more}
    />
  );

  const list = (
    <>
      {status === "loading" && (
        <div role="status" aria-label="Loading comments" className="mt-2">
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      )}
      {status === "error" && (
        <div role="alert" className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-sm text-muted-foreground">
          Couldn't load the comments
          <Button variant="outline" className="h-11 rounded-xl" onClick={reload} aria-label="Retry loading comments">Retry</Button>
        </div>
      )}
      {count === 0 && empty}
      {count > 0 && (
        <ul ref={listRef} aria-label="Comments" className="mt-1">
          {commentThreads(comments).map(({ comment, replies }) => row(comment, {
            replies: replies.length > 0 && replies.map((r) => row(r, { parent: comment })),
          }))}
        </ul>
      )}
    </>
  );
  const field = (
    <>
      <CommentField
        workoutId={workoutId}
        fieldRef={fieldRef}
        showField={showField}
        onFocus={backToField}
        draft={draft}
        setDraft={setDraft}
        quick={!isOwn}
        say={setSaid}
        onSent={onSent}
        onGone={reload}
      />
      <p role="status" className="sr-only">{said}</p>
    </>
  );
  return children({ list, field });
}

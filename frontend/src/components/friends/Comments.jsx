// Comments on a workout, on its page: read and written by whoever can see the workout, oldest first.
// Plain text only. They load by themselves, so the workout never waits for them.
import { useEffect, useId, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { deleteComment, getComments, postComment } from "../../api";
import { Button } from "../ui/button";
import { ConfirmSheet } from "../ui/sheet";
import { Skeleton } from "../ui/skeleton";
import { UserAvatar } from "../ui/user-avatar";
import { useKeptData, useKeptState } from "../../hooks/useKeptData";
import { useMinuteClock } from "../../hooks/useMinuteClock";
import { cn } from "../../lib/utils";
import {
  MAX_COMMENT_LENGTH, commentLength, commentTime, newClientId, sendFailure, showAboveKeyboard,
} from "../../utils/comments";
import { PersonName } from "./PersonName";
import { commentsKey, keepDeletedComment, keepSentComment } from "../../utils/keptFriends";
import { getKept, keptSince } from "../../utils/keptPages";
import { afterSlide } from "../../utils/pageMotion";

// Link state for the workout's page
export const OPEN_COMMENTS = { comments: "show" };
export const WRITE_COMMENT = { comments: "write" };

const COUNTER_FROM = 160;
const UNTOUCHED = { text: "", attempt: null };

/** The comments, or null when there are none to be had: not visible any more, or an older server. */
async function loadComments(workoutId) {
  try {
    return await getComments(workoutId);
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

function CommentRow({ workoutId, comment, now, onDeleted }) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const { username } = comment.user;

  const remove = async () => {
    const since = keptSince();
    setDeleting(true);
    setFailed(false);
    let gone = true;
    try {
      await deleteComment(workoutId, comment.id);
    } catch (err) {
      gone = err?.response?.status === 404; // someone was faster
    }
    if (since !== keptSince()) return; // logged out meanwhile
    if (gone) {
      keepDeletedComment(workoutId, comment.id);
      onDeleted();
    } else {
      setDeleting(false);
      setFailed(true);
    }
  };

  return (
    <li className={cn("flex items-start gap-2", deleting && "opacity-50")}>
      <UserAvatar user={comment.user} className="mt-0.5 h-7 w-7 text-xs" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <PersonName
            user={comment.user} isFriend={comment.is_friend}
            area="after:-inset-y-3 after:-left-9 after:right-0" className="min-w-0 break-words font-medium"
          />
          <time dateTime={comment.created_at} className="text-xs text-muted-foreground num">
            {commentTime(comment.created_at, now)}
          </time>
        </div>
        <p dir="auto" className="whitespace-pre-wrap break-words text-[0.9375rem] leading-snug">{comment.text}</p>
        {failed && <p role="alert" className="text-xs text-muted-foreground">Couldn't delete the comment. Try again.</p>}
      </div>
      {comment.can_delete && (
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2 -mt-1.5 h-11 w-11 shrink-0 text-muted-foreground"
          aria-label={`Delete comment by ${username}`}
          aria-disabled={deleting}
          onClick={() => !deleting && setAsking(true)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
      <ConfirmSheet
        open={asking}
        onOpenChange={setAsking}
        title="Delete this comment?"
        description="It's removed for everyone who can see this workout."
        icon={Trash2}
        confirmLabel="Delete"
        onConfirm={remove}
      />
    </li>
  );
}

/** Where a comment is typed. The text stays until the server has it, also after leaving the page. */
function CommentField({ workoutId, fieldRef, showField, say, onSent }) {
  const counterId = useId();
  const formRef = useRef(null);
  // `attempt`: the text last sent and its id, so sending that text again never makes a second comment
  const [{ text, attempt }, setDraft] = useKeptState(`comment:${workoutId}`, UNTOUCHED);
  const change = (patch) => setDraft((draft) => ({ ...UNTOUCHED, ...draft, ...patch }));
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState(null);

  // More lines, the counter or a message under the field: none of it may end up behind the keyboard
  const onResize = useRef(null);
  onResize.current = () => { if (document.activeElement === fieldRef.current) showField(); };
  useEffect(() => {
    const observer = new ResizeObserver(() => onResize.current());
    observer.observe(formRef.current);
    return () => observer.disconnect();
  }, []);

  const length = commentLength(text);
  const sendable = length > 0 && length <= MAX_COMMENT_LENGTH;

  const send = async () => {
    if (!sendable || sending) return;
    const since = keptSince();
    const sent = text.trim();
    const { clientId } = attempt?.text === sent ? attempt : { clientId: newClientId() };
    change({ attempt: { text: sent, clientId } });
    setSending(true);
    setFailure(null);
    say("");
    try {
      const comment = await postComment(workoutId, sent, clientId);
      if (since !== keptSince()) return; // logged out meanwhile
      keepSentComment(workoutId, comment);
      // else more was typed meanwhile, here or after coming back to this page
      setDraft((draft) => (draft.text.trim() === sent ? UNTOUCHED : { ...draft, attempt: null }));
      say("Comment sent");
      onSent();
      const { activeElement } = document;
      if (activeElement === document.body || formRef.current?.contains(activeElement)) {
        fieldRef.current?.focus({ preventScroll: true });
      }
    } catch (err) {
      if (since === keptSince()) setFailure(sendFailure(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      ref={formRef}
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="flex flex-wrap items-end justify-end gap-2">
        {/* The copy of the text in ::after makes the field as tall as its text, up to about 4 lines */}
        <div
          data-text={text}
          className="grid min-w-0 flex-1 basis-32 text-base after:invisible after:col-start-1 after:row-start-1 after:max-h-[7.5rem] after:overflow-hidden after:whitespace-pre-wrap after:break-words after:border after:px-3 after:py-2 after:content-[attr(data-text)_'_']"
        >
          <textarea
            ref={fieldRef}
            rows={1}
            value={text}
            placeholder="Write a comment"
            aria-label="Write a comment"
            aria-describedby={length >= COUNTER_FROM ? counterId : undefined}
            aria-invalid={length > MAX_COMMENT_LENGTH || undefined}
            onFocus={showField}
            onChange={(e) => change({ text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                send();
              }
            }}
            className="col-start-1 row-start-1 min-h-[44px] w-full resize-none break-words rounded-xl border border-input bg-transparent px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button
          type="submit"
          className="h-11 min-w-[5rem] shrink-0 rounded-xl px-3"
          disabled={!sendable}
          aria-disabled={sending}
          onMouseDown={(e) => e.preventDefault()} // the field keeps the focus, and the keyboard stays
        >
          {sending ? "Sending…" : "Send"}
        </Button>
      </div>
      {length >= COUNTER_FROM && (
        <p id={counterId} className={cn("mt-1 text-xs num", length > MAX_COMMENT_LENGTH ? "font-semibold" : "text-muted-foreground")}>
          {length}/{MAX_COMMENT_LENGTH}
          <span className="sr-only"> characters</span>
        </p>
      )}
      {failure && <p role="alert" className="mt-1 text-sm text-muted-foreground">{failure}</p>}
    </form>
  );
}

export function CommentsSection({ workoutId }) {
  const { data: comments, status, reload } = useKeptData(commentsKey(workoutId), () => loadComments(workoutId));
  const now = useMinuteClock();
  const [said, setSaid] = useState("");
  const sectionRef = useRef(null);
  const headingRef = useRef(null);
  const listRef = useRef(null);
  const fieldRef = useRef(null);

  const showField = () => showAboveKeyboard(fieldRef.current.form, listRef.current?.lastElementChild);

  // Opened from a comment on the Feed; not when coming back to this page, which is shown as it was left
  const { state } = useLocation();
  const opened = useNavigationType() === "PUSH" ? state?.comments : undefined;
  const openedRef = useRef(opened);
  useEffect(() => {
    if (openedRef.current === "write") {
      fieldRef.current?.focus({ preventScroll: true });
    } else if (openedRef.current === "show") {
      headingRef.current?.focus({ preventScroll: true });
      // Only once the page has slid in: scrolling during the slide moves the page under the pictures
      return afterSlide(() => sectionRef.current?.scrollIntoView?.({ block: "start" }));
    }
    return undefined;
  }, []);

  // Comments that load or are sent push the field down
  const count = comments?.length;
  useEffect(() => {
    if (fieldRef.current && document.activeElement === fieldRef.current) showField();
  }, [count]);

  // The keyboard opening (or growing) while the field has the focus
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    let height = viewport.height;
    const onResize = () => {
      const shrank = viewport.height < height;
      height = viewport.height;
      const zoomed = viewport.scale > 1.01;
      if (shrank && !zoomed && fieldRef.current && document.activeElement === fieldRef.current) showField();
    };
    viewport.addEventListener("resize", onResize);
    return () => viewport.removeEventListener("resize", onResize);
  }, []);

  if (comments === null) return null;

  const onDeleted = () => {
    setSaid("Comment deleted");
    headingRef.current?.focus({ preventScroll: true }); // its delete button is gone
  };

  return (
    <section ref={sectionRef} aria-label="Comments" className="mt-4 scroll-mt-16 rounded-xl border bg-card px-3 py-2.5">
      <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold focus:outline-none">Comments</h2>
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
      {count === 0 && <p className="mt-1 text-sm text-muted-foreground">No comments yet.</p>}
      {count > 0 && (
        <ul ref={listRef} aria-label="Comments" className="mt-2 space-y-3">
          {comments.map((comment) => (
            <CommentRow key={comment.id} workoutId={workoutId} comment={comment} now={now} onDeleted={onDeleted} />
          ))}
        </ul>
      )}
      <CommentField
        workoutId={workoutId}
        fieldRef={fieldRef}
        showField={showField}
        say={setSaid}
        onSent={() => { if (getKept(commentsKey(workoutId)) === undefined) reload(); }}
      />
      <p role="status" className="sr-only">{said}</p>
    </section>
  );
}

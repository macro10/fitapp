import { useEffect, useId, useRef, useState } from "react";
import { ArrowUp, Loader2, X } from "lucide-react";
import { postComment } from "../../api";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";
import { MAX_COMMENT_LENGTH, commentLength, isCommentGone, newClientId, sendFailure } from "../../utils/comments";
import { keepDeletedComment, keepSentComment } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";

const COUNTER_FROM = 160;
const QUICK_ANSWERS = ["Strong!", "Let's go", "Train together tomorrow?"];

// A draft. `to`: the comment being answered, { id, username }. `attempt`: what was last sent and its id, so sending
// that again never makes a second comment
export const UNTOUCHED = { text: "", attempt: null, to: null };

const keepFocus = (e) => e.preventDefault(); // the field keeps the focus, and the keyboard stays

// The min(rem,vw) lengths below: large text grows only as far as a small screen has room, so the list above keeps its own

/** Where a comment is typed. The text stays until the server has it, also after leaving the page. */
export function CommentField({ workoutId, fieldRef, showField, onFocus, draft, setDraft, quick, say, onSent, onGone }) {
  const counterId = useId();
  const formRef = useRef(null);
  const { text, attempt, to } = draft;
  const change = (patch) => setDraft((kept) => ({ ...UNTOUCHED, ...kept, ...patch }));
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

  /** `sent`: what was typed, or a quick answer. */
  const post = async (sent) => {
    if (sending) return;
    const since = keptSince();
    const typed = sent === text.trim();
    const replyTo = to?.id ?? null;
    const again = attempt?.text === sent && attempt.replyTo === replyTo;
    const clientId = again ? attempt.clientId : newClientId();
    change({ attempt: { text: sent, replyTo, clientId } });
    setSending(true);
    setFailure(null);
    say("");
    try {
      const comment = await postComment(workoutId, sent, clientId, replyTo);
      if (since !== keptSince()) return; // logged out meanwhile
      keepSentComment(workoutId, comment);
      setDraft((kept) => {
        // More may have been typed meanwhile, or another comment picked, here or after coming back to this page
        const left = kept.text.trim() === sent ? "" : kept.text;
        const done = !left.trim() && (kept.to?.id ?? null) === replyTo;
        // Another one may be under way: it keeps its id, for a retry
        const other = kept.attempt?.clientId === clientId ? null : kept.attempt;
        return { text: left, attempt: other, to: done ? null : kept.to };
      });
      say(replyTo ? "Reply sent" : "Comment sent");
      const { activeElement } = document;
      // Not after a quick answer: the keyboard would open
      if (typed && (activeElement === document.body || formRef.current?.contains(activeElement))) {
        fieldRef.current?.focus({ preventScroll: true });
      }
      onSent(comment, sent); // after the focus, which scrolls to the field
    } catch (err) {
      if (since !== keptSince()) return;
      setFailure(sendFailure(err));
      if (replyTo && isCommentGone(err)) {
        keepDeletedComment(workoutId, replyTo);
        setDraft((kept) => (kept.to?.id === replyTo ? { ...kept, to: null } : kept));
        onGone(); // the comment it was under may be gone too
      }
    } finally {
      setSending(false);
    }
  };
  const send = () => { if (sendable) post(text.trim()); };

  return (
    <form
      ref={formRef}
      className="mt-[min(0.75rem,3.75vw)]"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {quick && length === 0 && (
        <div role="group" aria-label="Quick answers" className="-mx-3 mb-[min(0.5rem,2.5vw)] flex gap-[min(0.5rem,2.5vw)] overflow-x-auto px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {QUICK_ANSWERS.map((answer) => (
            <Button
              key={answer}
              type="button"
              variant="secondary"
              className="h-auto min-h-[44px] shrink-0 rounded-full px-[min(1rem,5vw)] py-[min(0.5rem,2.5vw)] text-[length:min(0.875rem,5vw)] font-medium leading-[1.42857] focus-visible:ring-inset focus-visible:ring-offset-0"
              aria-disabled={sending}
              onMouseDown={keepFocus}
              onClick={() => post(answer)}
            >
              {answer}
            </Button>
          ))}
        </div>
      )}
      {to && (
        <div className="flex items-center justify-between gap-2 text-[length:min(0.875rem,5vw)] leading-[1.42857] text-muted-foreground">
          <span className="min-w-0 break-words">Reply to <bdi className="font-medium text-foreground">{to.username}</bdi></span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mr-2 h-[min(2.75rem,48px)] w-[min(2.75rem,48px)] shrink-0"
            aria-label="Cancel reply"
            onMouseDown={keepFocus}
            onClick={(e) => {
              if (document.activeElement === e.currentTarget) fieldRef.current?.focus({ preventScroll: true });
              change({ to: null });
            }}
          >
            <X className="h-[min(1rem,20px)] w-[min(1rem,20px)]" />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-[min(0.5rem,2.5vw)]">
        {/* The copy of the text in ::after makes the field as tall as its text, up to about 4 lines */}
        <div
          data-text={text}
          className="grid min-w-0 flex-1 text-[length:min(1rem,5.5vw)] leading-[1.5] after:invisible after:col-start-1 after:row-start-1 after:max-h-[min(7.5rem,37.5vw)] after:overflow-hidden after:whitespace-pre-wrap after:break-words after:border after:px-[min(1rem,5vw)] after:py-[min(0.5rem,2.5vw)] after:content-[attr(data-text)_'_']"
        >
          <textarea
            ref={fieldRef}
            rows={1}
            dir="auto"
            value={text}
            placeholder={to ? "Reply" : "Comment"} // short: with large text a small phone has no room for more
            aria-label={to ? `Write a reply to ${to.username}` : "Write a comment"}
            aria-describedby={length >= COUNTER_FROM ? counterId : undefined}
            aria-invalid={length > MAX_COMMENT_LENGTH || undefined}
            onFocus={onFocus}
            onChange={(e) => change({ text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                send();
              }
            }}
            className="col-start-1 row-start-1 min-h-[44px] w-full resize-none break-words rounded-[1.375rem] border border-input bg-transparent px-[min(1rem,5vw)] py-[min(0.5rem,2.5vw)] text-[length:min(1rem,5.5vw)] leading-[1.5] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button
          type="submit"
          size="icon"
          className="h-[min(2.75rem,48px)] w-[min(2.75rem,48px)] shrink-0 rounded-full"
          aria-label={sending ? "Sending…" : "Send"}
          disabled={!sendable}
          aria-disabled={sending}
          onMouseDown={keepFocus}
        >
          {sending ? <Loader2 className="h-[min(1.25rem,22px)] w-[min(1.25rem,22px)] motion-safe:animate-spin" /> : <ArrowUp className="h-[min(1.25rem,22px)] w-[min(1.25rem,22px)]" />}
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

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteComment } from "../../api";
import { ConfirmSheet } from "../ui/sheet";
import { UserAvatar } from "../ui/user-avatar";
import { cn } from "../../lib/utils";
import { commentTime } from "../../utils/comments";
import { keepDeletedComment } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";
import { CommentLike } from "./CommentLike";
import { PersonName } from "./PersonName";

function TextButton({ className, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        "min-h-[44px] min-w-[44px] rounded-md pr-3 text-left text-[0.8125rem] font-semibold text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    />
  );
}

/** A comment with its `replies` (rows) under it, or a reply, with the comment it is under as `parent`. */
export function CommentRow({ workoutId, comment, parent, replies, mine, now, linkPeople = true, onReply, onDeleted, onLikeGone, say }) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const { user, reply_to: answered } = comment;
  const canReply = comment.parent_id !== undefined; // else an older server

  const remove = async () => {
    const since = keptSince();
    setDeleting(true);
    setFailed(false);
    say(""); // so that a second "Comment deleted" is announced too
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
    <li data-comment={comment.id} className={cn(deleting && "opacity-50")}>
      {/* With very large text the words go under the picture, at full width, and the heart under them */}
      <div className="flex flex-wrap items-start gap-x-3 pt-2">
        <UserAvatar user={user} className={cn("shrink-0 text-xs", parent ? "h-7 w-7" : "h-9 w-9")} />
        <div className="min-w-0 flex-1 basis-24 text-sm">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <PersonName
              user={user} isFriend={linkPeople && comment.is_friend}
              area={cn("after:-top-1 after:right-0 after:h-11", parent ? "after:-left-10" : "after:-left-12")}
              className="min-w-0 max-w-full break-words font-semibold"
            />
            <time dateTime={comment.created_at} className="whitespace-nowrap text-[0.8125rem] text-muted-foreground num">
              {commentTime(comment.created_at, now)}
            </time>
          </div>
          <p dir="auto" className="whitespace-pre-wrap break-words text-[0.9375rem] leading-snug">
            {parent && answered && answered.id !== parent.user.id && (
              <><bdi className="font-medium text-muted-foreground"><span className="sr-only">To </span>{answered.username}</bdi>{" "}</>
            )}
            {comment.text}
          </p>
          {failed && <p role="alert" className="text-xs text-muted-foreground">Couldn't delete the comment. Try again.</p>}
          {(canReply || comment.can_delete) && (
            <div className="flex flex-wrap gap-x-2">
              {canReply && (
                <TextButton aria-label={`Reply to ${user.username}`} onClick={() => onReply(comment)}>Reply</TextButton>
              )}
              {comment.can_delete && (
                <TextButton
                  className="font-medium"
                  aria-label={`Delete comment by ${user.username}`}
                  aria-disabled={deleting}
                  onClick={() => !deleting && setAsking(true)}
                >
                  Delete
                </TextButton>
              )}
            </div>
          )}
        </div>
        {comment.like_count !== undefined && <CommentLike workoutId={workoutId} comment={comment} mine={mine} onGone={onLikeGone} />}
      </div>
      {replies && <ul aria-label={`Replies to ${user.username}`} className="pl-[min(3rem,20%)]">{replies}</ul>}
      <ConfirmSheet
        open={asking}
        onOpenChange={setAsking}
        title="Delete this comment?"
        description={`It's removed for everyone who can see this workout.${replies ? " Its replies are removed too." : ""}`}
        icon={Trash2}
        confirmLabel="Delete"
        onConfirm={remove}
      />
    </li>
  );
}

// What can be done with a post on the Feed: react and comment; on the viewer's own, who reacted.
import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { cn } from "../../lib/utils";
import { whoseWorkout } from "../../utils/reactions";
import { pressSelfClass } from "../ui/link-card";
import { CommentsSheet } from "./CommentsSheet";
import { Username } from "./PersonName";
import { PeopleLine } from "./ReactedBy";
import { ReactionButton, useReactions } from "./Reactions";

const buttonStyle = cn(
  pressSelfClass,
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
);

/** The newest comment in at most two lines (a long name above them), and how many there are; opens them all. */
function LatestComment({ item, onOpen }) {
  const { user, text } = item.latest_comment;
  const name = <Username name={user.username} className="font-semibold" />;
  const nameAbove = user.username.length > 20; // it would take the lines of the text
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      data-testid="latest-comment"
      className={cn("flex min-h-[44px] w-full flex-col items-start justify-center px-[min(1rem,5vw)] py-1.5 text-left text-[length:min(0.875rem,6vw)] leading-[1.43]", buttonStyle)}
    >
      {nameAbove && <span className="max-w-full break-words">{name}</span>}
      <span className="line-clamp-2 max-w-full break-words">
        {!nameAbove && name}<span className="sr-only">:</span> <bdi>{text}</bdi>
      </span>{" "}
      {item.comment_count > 1 && <span className="text-[length:min(0.75rem,5vw)] leading-[1.34] text-muted-foreground num">View all {item.comment_count} comments</span>}
    </button>
  );
}

function CommentButton({ item, onOpen }) {
  const count = item.comment_count;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`Comment on ${whoseWorkout(item)}${count > 0 ? `, ${count} ${count === 1 ? "comment" : "comments"}` : ""}`}
      className={cn("inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-muted-foreground hover:text-foreground", buttonStyle)}
    >
      <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      {count > 0 && <span className="num">{count}</span>}
    </button>
  );
}

/** Under a full post. `reactions`: the post's useReactions. */
export function PostActions({ item, reactions }) {
  const [comments, setComments] = useState({ open: false, start: "show" });
  const open = (start) => setComments({ open: true, start });
  return (
    <>
      <div className="flex min-h-[12px] flex-wrap items-center px-1">
        {!item.is_own && <ReactionButton reactions={reactions} workout={item} />}
        {item.comment_count !== undefined && <CommentButton item={item} onOpen={() => open(item.comment_count > 0 ? "show" : "write")} />} {/* else an older server */}
      </div>
      <PeopleLine workoutId={item.workout_id} reactions={reactions} />
      {item.latest_comment && <LatestComment item={item} onOpen={() => open("show")} />}
      <CommentsSheet
        open={comments.open} onOpenChange={(next) => setComments((was) => ({ ...was, open: next }))} start={comments.start}
        workoutId={item.workout_id} ownerId={item.user?.id} isOwn={item.is_own}
      />
    </>
  );
}

/** The reaction at the end of a friend's routine line. `onTap`: before a reaction is given or taken back. */
export function LineReaction({ item, onTap }) {
  const reactions = useReactions(item.workout_id, item);
  const tap = (kind) => {
    onTap();
    reactions.tap(kind);
  };
  return <ReactionButton reactions={{ ...reactions, tap }} workout={item} compact />;
}

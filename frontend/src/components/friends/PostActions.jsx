// What can be done with a post on the Feed: react and comment; on the viewer's own, who reacted.
import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import { cn } from "../../lib/utils";
import { friendWorkoutPath } from "../../utils/feedPost";
import { whoseWorkout } from "../../utils/reactions";
import { pressSelfClass } from "../ui/link-card";
import { OPEN_COMMENTS, WRITE_COMMENT } from "./Comments";
import { Username } from "./PersonName";
import { PeopleLine } from "./ReactedBy";
import { ReactionButton, useReactions } from "./Reactions";

const linkStyle = cn(
  pressSelfClass,
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
);

/** The newest comment in at most two lines (a long name above them), and how many there are; opens the workout at its comments. */
function LatestComment({ item }) {
  const { user, text } = item.latest_comment;
  const name = <Username name={user.username} className="font-semibold" />;
  const nameAbove = user.username.length > 20; // it would take the lines of the text
  return (
    <Link
      to={friendWorkoutPath(item.workout_id)}
      state={OPEN_COMMENTS}
      data-testid="latest-comment"
      className={cn("flex min-h-[44px] flex-col justify-center px-[min(1rem,5vw)] py-1.5 text-[length:min(0.875rem,6vw)] leading-[1.43]", linkStyle)}
    >
      {nameAbove && <span className="break-words">{name}</span>}
      <span className="line-clamp-2 break-words">
        {!nameAbove && name}<span className="sr-only">:</span> <bdi>{text}</bdi>
      </span>{" "}
      {item.comment_count > 1 && <span className="text-[length:min(0.75rem,5vw)] leading-[1.34] text-muted-foreground num">View all {item.comment_count} comments</span>}
    </Link>
  );
}

function CommentButton({ item }) {
  return (
    <Link
      to={friendWorkoutPath(item.workout_id)}
      state={WRITE_COMMENT}
      aria-label={`Comment on ${whoseWorkout(item)}`}
      className={cn("inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground", linkStyle)}
    >
      <MessageCircle className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

/** Under a full post. `reactions`: the post's useReactions. */
export function PostActions({ item, reactions }) {
  return (
    <>
      <div className="flex min-h-[12px] flex-wrap items-center px-1">
        {!item.is_own && <ReactionButton reactions={reactions} workout={item} />}
        {item.comment_count !== undefined && <CommentButton item={item} />} {/* else an older server */}
      </div>
      <PeopleLine workoutId={item.workout_id} reactions={reactions} />
      {item.latest_comment && <LatestComment item={item} />}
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

import { useRef, useState } from "react";
import { Heart } from "lucide-react";
import { likeComment, unlikeComment } from "../../api";
import { cn } from "../../lib/utils";
import { isCommentGone } from "../../utils/comments";
import { keepCommentLikes, keepDeletedComment } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";

const likes = (count) => `${count} ${count === 1 ? "like" : "likes"}`;
const BOX = "-mr-2 ml-auto flex min-h-[52px] min-w-[44px] shrink-0 flex-col items-center gap-0.5 pt-2 text-xs num";

/** The heart on a comment: changes at once, goes back when it can't be saved. On one's own only the count. */
export function CommentLike({ workoutId, comment, mine, onGone }) {
  const [wanted, setWanted] = useState(null); // until the server has it
  const [failed, setFailed] = useState(false);
  const latest = useRef(null);
  const saving = useRef(false);
  const liked = wanted ?? comment.liked_by_me;
  const count = comment.like_count + Number(liked) - Number(comment.liked_by_me);

  if (mine) {
    if (count === 0) return null;
    return (
      <span className={cn(BOX, "text-muted-foreground")}>
        <Heart aria-hidden="true" className="h-[1.125rem] w-[1.125rem]" />
        <span aria-hidden="true">{count}</span>
        <span className="sr-only">{likes(count)}</span>
      </span>
    );
  }

  const toggle = async () => {
    latest.current = !liked;
    setWanted(!liked);
    setFailed(false);
    if (saving.current) return; // the one under way goes on with the latest tap
    saving.current = true;
    const since = keptSince();
    let saved = comment.liked_by_me;
    try {
      while (latest.current !== saved) {
        const next = latest.current;
        const answer = await (next ? likeComment : unlikeComment)(workoutId, comment.id);
        if (since !== keptSince()) return; // logged out meanwhile
        keepCommentLikes(workoutId, comment.id, answer);
        saved = next;
      }
    } catch (err) {
      if (since !== keptSince()) return;
      if (isCommentGone(err)) keepDeletedComment(workoutId, comment.id);
      if (err?.response?.status === 404) onGone();
      else setFailed(true);
    } finally {
      saving.current = false;
      setWanted(null);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Like comment by ${comment.user.username}${count > 0 ? `, ${likes(count)}` : ""}`}
        aria-pressed={liked}
        onClick={toggle}
        className={cn(BOX, "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", liked ? "text-primary" : "text-muted-foreground")}
      >
        <Heart aria-hidden="true" className={cn("h-[1.125rem] w-[1.125rem]", liked && "fill-current")} />
        {count > 0 && <span>{count}</span>}
      </button>
      {failed && <span role="alert" className="w-full text-right text-xs text-muted-foreground">Couldn't save your like. Try again.</span>}
    </>
  );
}

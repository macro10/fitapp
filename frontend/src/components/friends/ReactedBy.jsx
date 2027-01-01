// Who reacted to a workout: a line of faces and words under a post, and the list of everyone it opens.
import { useState } from "react";
import { useUsername } from "../../contexts/AuthContext";
import { useFriendWorkout } from "../../hooks/useFriendWorkout";
import { cn } from "../../lib/utils";
import { everyoneWhoReacted, reactionWords } from "../../utils/reactions";
import { LoadError } from "../ui/load-error";
import { Sheet, SheetContent } from "../ui/sheet";
import { Skeleton } from "../ui/skeleton";
import { UserAvatar } from "../ui/user-avatar";
import { PersonName, Username } from "./PersonName";
import { ReactionIcon } from "./Reactions";

/** Everyone with their kind. `linkPeople`: friends' names open their pages. */
export function ReactedList({ reactedBy, linkPeople = true, className }) {
  return (
    <ul aria-label="Reactions from" className={cn("space-y-1.5", className)}>
      {reactedBy.map(({ user, kind, is_friend }) => (
        <li key={user.id} className={cn("flex items-center gap-2", (is_friend || !linkPeople) && "min-h-[44px]")}>
          <UserAvatar user={user} className="h-7 w-7 text-xs" />
          <PersonName
            user={user} isFriend={linkPeople && is_friend} area="after:-inset-y-3 after:-left-9 after:right-0"
            className="min-w-0 break-words text-sm"
          />
          <ReactionIcon kind={kind} />
        </li>
      ))}
    </ul>
  );
}

/** In the sheet, so only loaded once it opens. */
function Everyone({ workoutId }) {
  const { data: workout, status, error, reload } = useFriendWorkout(workoutId);
  if (workout) {
    const reactedBy = everyoneWhoReacted(workout);
    if (reactedBy.length === 0) return <p className="py-4 text-sm text-muted-foreground">No reactions any more.</p>;
    return <ReactedList reactedBy={reactedBy} linkPeople={false} />;
  }
  if (workout === null) return <p className="py-4 text-sm text-muted-foreground">Workout not available</p>;
  if (status === "error") return <LoadError title="Couldn't load the reactions" error={error} onRetry={reload} className="py-6" />;
  return (
    <div role="status" aria-label="Loading reactions" className="space-y-1.5">
      {[1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full rounded-xl" />)}
    </div>
  );
}

/** "You, Noah and 3 others" with up to three faces; nothing when nobody reacted. */
export function PeopleLine({ workoutId, reactions }) {
  const [open, setOpen] = useState(false);
  const username = useUsername() || "You";
  const words = reactionWords(reactions);
  const faces = [...(reactions.mine ? [{ id: "you", username }] : []), ...reactions.others.map(({ user }) => user)].slice(0, 3);
  return (
    <>
      {words.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-testid="people-line"
          className="flex min-h-[44px] w-full items-center gap-[min(0.5rem,2.5vw)] px-[min(1rem,5vw)] py-1.5 text-left text-[length:min(0.875rem,6vw)] leading-[1.43] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {faces.length > 0 && (
            <span aria-hidden="true" className="flex shrink-0 -space-x-[min(0.5rem,2.5vw)]">
              {faces.map((user) => (
                <span key={user.id} className="rounded-full bg-background ring-2 ring-background">
                  <UserAvatar short user={user} className="h-[min(1.5rem,7.5vw)] w-[min(1.5rem,7.5vw)] text-[length:min(0.625rem,3.5vw)]" />
                </span>
              ))}
            </span>
          )}
          <span className="min-w-0 break-words">
            <span className="sr-only">Reactions: </span>
            {words.map((part, i) => (part.name ? <Username key={i} name={part.name} className={cn(part.name.length > 16 && "inline-block max-w-full")} /> : part))}
          </span>
        </button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title="Reactions"><Everyone workoutId={workoutId} /></SheetContent>
      </Sheet>
    </>
  );
}

// What friends did, behind the bell on the Feed: what waits for an answer on top, then the news.
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { acceptFriendRequest, declineFriendRequest } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { activityItemKey, useActivity } from "../../hooks/useActivity";
import { useSubmit } from "../../hooks/useSubmit";
import { cn } from "../../lib/utils";
import { activityWords } from "../../utils/activity";
import { commentTime } from "../../utils/comments";
import CrewInvitations from "../crew/CrewInvitations";
import { Button } from "../ui/button";
import { LoadError } from "../ui/load-error";
import { Sheet, SheetContent } from "../ui/sheet";
import { UserAvatar } from "../ui/user-avatar";
import { OPEN_COMMENTS } from "./Comments";

// Large text grows only as far as a narrow phone has room for, as in the posts
const AVATAR = "h-[min(2.5rem,12.5vw)] w-[min(2.5rem,12.5vw)] shrink-0 text-[length:min(0.875rem,4.5vw)]";
const SENTENCE = "break-words text-[length:min(0.9375rem,6vw)] leading-[1.34]";

function FriendRequest({ request: { id, from }, onAccepted, onGone }) {
  const { toast } = useToast();
  const { saving, error, submit } = useSubmit();
  const pressed = useRef(null);
  useEffect(() => { if (error && !saving) pressed.current?.focus(); }, [error, saving]); // it was disabled meanwhile

  const answer = (button, send, onDone) => {
    pressed.current = button;
    return submit(async () => {
      try {
        await send(id);
        onDone?.(from);
      } catch (err) {
        if (err?.response?.status !== 404) throw err;
        toast({ title: "This request is no longer open" });
        onDone?.(null);
      }
      onGone(id);
    });
  };

  return (
    <li className="flex gap-3 py-3">
      <UserAvatar user={from} className={AVATAR} />
      <div className="min-w-0 flex-1">
        <p className={SENTENCE}>
          <b className="font-semibold"><bdi>{from.username}</bdi></b> wants to be friends
        </p>
        {error && <p role="alert" className="mt-2 text-sm">That didn't go through. Try again.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            type="button" className="h-11 px-5" disabled={saving} aria-label={`Accept ${from.username}`}
            onClick={(e) => answer(e.currentTarget, acceptFriendRequest, onAccepted)}
          >
            Accept
          </Button>
          <Button
            type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={saving}
            aria-label={`Not now, ${from.username}`} onClick={(e) => answer(e.currentTarget, declineFriendRequest)}
          >
            Not now
          </Button>
        </div>
      </div>
    </li>
  );
}

function ActivityRow({ item }) {
  const { who, what } = activityWords(item);
  // A long name is cut, so that what happened stays readable
  const nameWidth = who.filter((part) => part.name !== undefined).length > 1 ? "max-w-[45%]" : "max-w-full";
  return (
    <li>
      <Link
        to={`/friends/workouts/${item.workout?.id}`}
        state={item.kind === "reaction" ? undefined : OPEN_COMMENTS}
        className="-mx-2 flex min-h-[44px] items-center gap-3 rounded-xl px-2 py-3"
      >
        <UserAvatar user={item.user ?? item.people[0]?.user} className={AVATAR} />
        <span className="min-w-0 flex-1">
          <span className={cn(item.kind === "reaction" ? "block" : "line-clamp-3", SENTENCE)}>
            <b className="font-semibold">
              {who.map((part, i) => (part.name === undefined ? part : <bdi key={i} className={cn("inline-block truncate align-bottom", nameWidth)}>{part.name}</bdi>))}
            </b>{" "}
            {what}
          </span>
          <span className="mt-0.5 block text-[length:min(0.875rem,5.5vw)] leading-[1.43] text-muted-foreground">{commentTime(item.created_at)}</span>
        </span>
        {item.new && (
          <span className="h-2 w-2 shrink-0 rounded-full bg-primary"><span className="sr-only">New</span></span>
        )}
      </Link>
    </li>
  );
}

function ActivitySkeleton() {
  return (
    <div role="status" aria-label="Loading activity">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex animate-pulse items-center gap-3 py-3 motion-reduce:animate-none">
          <div className="h-10 w-10 shrink-0 rounded-full bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-4/5 rounded bg-muted" />
            <div className="h-3 w-1/4 rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ActivityList({ crew, onAccepted, onInvitationAnswered, focusTitle }) {
  const { data, status, error, reload, removeRequest, removeInvitation } = useActivity();
  if (status === "loading") return <ActivitySkeleton />;
  if (status === "error") return <LoadError title="Couldn't load your activity" error={error} onRetry={reload} />;

  const { requests, invitations, items } = data;
  if (requests.length + invitations.length + items.length === 0) {
    return (
      <div className="px-3 py-12 text-center">
        <p className="font-semibold">Nothing new yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Reactions, comments and friend requests show up here.</p>
      </div>
    );
  }
  // The buttons that had the focus are gone with the one that was answered
  const requestGone = (id) => {
    removeRequest(id);
    focusTitle();
  };
  const invitationGone = (crewId) => {
    removeInvitation(crewId);
    onInvitationAnswered();
    focusTitle();
  };
  return (
    <>
      {requests.length > 0 && (
        <ul aria-label="Friend requests">
          {requests.map((request) => (
            <FriendRequest key={request.id} request={request} onAccepted={onAccepted} onGone={requestGone} />
          ))}
        </ul>
      )}
      {invitations.length > 0 && (
        <div className="flex flex-col gap-3 py-2">
          {invitations.map((invitation) => (
            <CrewInvitations
              key={invitation.crew.id} invitations={[invitation]} change={crew.change} reload={crew.reload}
              onAnswered={() => invitationGone(invitation.crew.id)}
            />
          ))}
        </div>
      )}
      {items.length > 0 && (
        <ul aria-label="News">{items.map((item) => <ActivityRow key={activityItemKey(item)} item={item} />)}</ul>
      )}
    </>
  );
}

/**
 * Loads when it opens. `crew`: what useCrew gives. `onAccepted(user)`: null when the request was gone.
 * `onInvitationAnswered()`: the user may be in a crew now.
 */
export default function ActivitySheet({ open, onOpenChange, ...list }) {
  const titleRef = useRef(null);
  const focusTitle = () => titleRef.current?.focus({ preventScroll: true });
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title="Activity"
        titleRef={titleRef}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          focusTitle();
        }}
        className="h-[max(70dvh,22rem)]"
      >
        <ActivityList {...list} focusTitle={focusTitle} />
      </SheetContent>
    </Sheet>
  );
}

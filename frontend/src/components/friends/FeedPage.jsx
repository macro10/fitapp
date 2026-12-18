import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, RotateCcw, UserPlusIcon, UsersIcon } from "lucide-react";
import { getFeed } from "../../api";
import { MANAGE_FRIENDS_PATH } from "../../constants/tabs";
import { Button, buttonVariants } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { useToast } from "../../hooks/use-toast";
import { useCrew } from "../../hooks/useCrew";
import { useFeed } from "../../hooks/useFeed";
import { useFriendRequests } from "../../hooks/useFriendRequests";
import { useInviteLink } from "../../hooks/useInviteLink";
import { FEED_KEY } from "../../utils/keptFriends";
import CrewCard from "../crew/CrewCard";
import { FeedDays } from "./FeedItem";
import FriendRequests from "./FriendRequests";
import LoadMore from "./LoadMore";
import ShareInvite from "./ShareInvite";

const CREW_WAIT_MS = 1500;

function NoFriends() {
  const invite = useInviteLink();
  return (
    <div className="mb-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <UsersIcon className="h-6 w-6" />
      </span>
      <p className="font-semibold">No friends yet</p>
      <p className="max-w-[30ch] text-sm text-muted-foreground">
        Invite someone to see each other's workouts here.
      </p>
      <ShareInvite invite={invite}>Invite a friend</ShareInvite>
      <Link
        to={MANAGE_FRIENDS_PATH}
        className={buttonVariants({ variant: "ghost", className: "h-auto min-h-[44px] whitespace-normal text-muted-foreground" })}
      >
        Add by username
      </Link>
    </div>
  );
}

/** A day with one full post and a card of two lines. */
function FeedSkeleton() {
  return (
    <div aria-label="Loading feed" role="status">
      <Skeleton className="mb-2 h-5 w-16" />
      <Skeleton className="h-44 w-full rounded-2xl" />
      <Skeleton className="mt-2 h-[5.5rem] w-full rounded-2xl" />
    </div>
  );
}

/** Friends tab: the Feed of the user's own and friends' workouts, newest first, paged with Load more. */
export default function FeedPage() {
  const navigate = useNavigate();
  const { feed, status, reload, more } = useFeed(FEED_KEY, getFeed);
  const crew = useCrew();
  const friendRequests = useFriendRequests();
  const { toast } = useToast();
  // The cards above would push each other and the Feed down, so all come together: not waiting for long, and not
  // when the Feed is kept. Once shown it stays, also when they load again.
  const [shown, setShown] = useState(status !== "loading");
  const [waitedOut, setWaitedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaitedOut(true), CREW_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const waiting = !shown && !waitedOut && (crew.status === "loading" || friendRequests.status === "loading");
  const showing = status !== "loading" && !waiting;
  useEffect(() => { if (showing) setShown(true); }, [showing]);
  /** `friend`: null when the request was gone, perhaps because an earlier try had worked. */
  const onAccepted = async (friend) => {
    if (friend) toast({ title: `You and ${friend.username} are now friends` });
    if (!(await reload())) toast({ title: "Couldn't refresh the feed" });
  };

  let body;
  if (status === "error") {
    body = (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-10 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <p className="font-semibold">Couldn't load the feed</p>
        <Button variant="outline" className="h-11 min-w-[8rem]" onClick={reload}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  } else if (!showing) {
    body = (
      <FeedSkeleton />
    );
  } else {
    const { items, next, hasFriends, crewMoments = [], challengeMoments = [] } = feed;
    const moments = [...crewMoments, ...challengeMoments];
    body = (
      <>
        {!hasFriends && <NoFriends />}
        {items.length === 0 && moments.length === 0 ? (
          hasFriends && (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              No workouts yet. Finished workouts from you and your friends show up here.
            </p>
          )
        ) : (
          <FeedDays items={items} moments={moments} more={!!next} />
        )}
        <LoadMore more={more} />
      </>
    );
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 pt-4 pb-4">
      <header className="mb-5 flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-muted-foreground">FitApp</div>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">Friends</h1>
        </div>
        {/* px: next to the title there is no room for a button that grows with the text */}
        <Button
          variant="outline"
          size="icon"
          className="h-[44px] w-[44px] shrink-0 rounded-full"
          aria-label="Manage friends"
          onClick={() => navigate(MANAGE_FRIENDS_PATH)}
        >
          <UserPlusIcon className="h-[20px] w-[20px]" />
        </Button>
      </header>
      <FriendRequests friendRequests={friendRequests} onAccepted={onAccepted} held={waiting} late={shown} />
      <CrewCard crew={crew} canStart={!!feed?.hasFriends} held={waiting} late={shown} />
      {body}
    </div>
  );
}

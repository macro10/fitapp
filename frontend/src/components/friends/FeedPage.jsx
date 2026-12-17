import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, RotateCcw, UserPlusIcon, UsersIcon } from "lucide-react";
import { getFeed } from "../../api";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { useCrew } from "../../hooks/useCrew";
import { useKeptData } from "../../hooks/useKeptData";
import { FEED_KEY } from "../../utils/keptFriends";
import { getKept } from "../../utils/keptPages";
import CrewCard from "../crew/CrewCard";
import { FeedDays } from "./FeedItem";

const CREW_WAIT_MS = 1500;

export const MANAGE_FRIENDS_PATH = "/friends/manage";

function NoFriends({ onAdd }) {
  return (
    <div className="mb-4 flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <UsersIcon className="h-6 w-6" />
      </span>
      <p className="font-semibold">No friends yet</p>
      <p className="max-w-[30ch] text-sm text-muted-foreground">
        Add friends to see each other's workouts here.
      </p>
      <Button className="h-11 min-w-[9rem]" onClick={onAdd}>
        <UserPlusIcon className="mr-1 h-4 w-4" />
        Add friends
      </Button>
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

/** Adds a page to the Feed. A workout saved meanwhile shifts pages: skip items already shown. */
function addPage(feed, { results, next, has_friends }) {
  const seen = new Set(feed.items.map((i) => i.workout_id));
  return {
    items: [...feed.items, ...results.filter((i) => !seen.has(i.workout_id))],
    next,
    hasFriends: has_friends,
    pages: feed.pages + 1,
  };
}

/** As many pages as were loaded before; one after the other, since there may be fewer by now. */
async function loadFeed() {
  const wanted = getKept(FEED_KEY)?.pages ?? 1;
  let feed = addPage({ items: [], pages: 0 }, await getFeed(1));
  while (feed.next && feed.pages < wanted) feed = addPage(feed, await getFeed(feed.next));
  return feed;
}

/** Friends tab: the Feed of the user's own and friends' workouts, newest first, paged with Load more. */
export default function FeedPage() {
  const navigate = useNavigate();
  const { data: feed, status, reload, setData } = useKeptData(FEED_KEY, loadFeed);
  const crew = useCrew();
  // The crew card above would push the Feed down, so the Feed waits for it: not for long, and not when it is kept
  const [waitedOut, setWaitedOut] = useState(status !== "loading");
  useEffect(() => {
    if (crew.status !== "loading") return undefined;
    const timer = setTimeout(() => setWaitedOut(true), CREW_WAIT_MS);
    return () => clearTimeout(timer);
  }, [crew.status]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);

  const loadMore = async () => {
    setLoadingMore(true);
    setMoreError(false);
    try {
      const page = await getFeed(feed.next);
      setData((shown) => addPage(shown, page));
    } catch {
      setMoreError(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const manage = () => navigate(MANAGE_FRIENDS_PATH);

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
  } else if (status === "loading" || (crew.status === "loading" && !waitedOut)) {
    body = (
      <FeedSkeleton />
    );
  } else {
    const { items, next, hasFriends } = feed;
    body = (
      <>
        {!hasFriends && <NoFriends onAdd={manage} />}
        {items.length === 0 ? (
          hasFriends && (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              No workouts yet. Finished workouts from you and your friends show up here.
            </p>
          )
        ) : (
          <FeedDays items={items} />
        )}
        {next && (
          <div className="mt-4 flex flex-col items-center gap-2">
            {moreError && <p role="alert" className="text-sm text-muted-foreground">Couldn't load more. Try again.</p>}
            <Button variant="outline" className="h-11 min-w-[9rem]" disabled={loadingMore} onClick={loadMore}>
              {loadingMore ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 pt-4 pb-4">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-muted-foreground">FitApp</div>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">Friends</h1>
        </div>
        <Button variant="outline" size="sm" className="h-10" onClick={manage}>
          <UsersIcon className="mr-1 h-4 w-4" />
          Manage friends
        </Button>
      </header>
      <CrewCard crew={crew} late={waitedOut} />
      {body}
    </div>
  );
}

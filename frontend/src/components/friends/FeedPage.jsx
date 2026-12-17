import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, RotateCcw, UserPlusIcon, UsersIcon } from "lucide-react";
import { getFeed } from "../../api";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { UserAvatar } from "../ui/user-avatar";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useKeptData } from "../../hooks/useKeptData";
import { FEED_KEY } from "../../utils/keptFriends";
import { getKept } from "../../utils/keptPages";
import { formatVolume } from "../../utils/weight";
import { relativeDay } from "../../utils/workoutWeeks";
import { cardioCardText } from "../../utils/workoutSummary";
import PrBadges from "./PrBadges";
import { KudosButton, KudosCount, useKudos } from "./KudosButton";

const FEED_PR_BADGES = 3;

export const MANAGE_FRIENDS_PATH = "/friends/manage";
export const friendWorkoutPath = (workoutId) => `/friends/workouts/${workoutId}`;

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Feed Item: avatar + username, workout name, relative date, exercises · sets · volume, cardio chip, PR badges
 * (first 3); opens the read-only workout. Kudos: a toggle on friends' items, just the count on the viewer's own.
 */
function FeedItem({ item }) {
  const unit = useWeightUnit();
  const kudos = useKudos(item.workout_id, item);
  const name = (item.name || "").trim() || "Untitled Workout";
  const cardio = cardioCardText(item);
  const volume = Number(item.total_volume) || 0;
  const stats = [plural(item.exercise_count, "exercise"), plural(item.total_sets, "set")];
  if (volume > 0) stats.push(formatVolume(volume, unit, { label: true }));

  return (
    <li data-testid="feed-item" className="overflow-hidden rounded-xl border bg-card shadow-card">
      <Link
        to={friendWorkoutPath(item.workout_id)}
        className={`block p-3 ${item.is_own && !item.kudos_count ? "" : "pb-2"} transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
      >
        <div className="flex items-center gap-3">
          <UserAvatar user={item.user} className="h-9 w-9" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{item.user.username}</div>
            <div className="text-xs text-muted-foreground" data-testid="feed-item-date">{relativeDay(item.workout_day)}</div>
          </div>
        </div>
        <div className="mt-2 font-semibold">{name}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground num">
          <span data-testid="feed-item-stats">{stats.join(" · ")}</span>
          {cardio && (
            <span
              data-testid="feed-item-cardio"
              className="rounded-full bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-medium text-primary"
            >
              {cardio}
            </span>
          )}
        </div>
        <PrBadges prs={item.prs} limit={FEED_PR_BADGES} className="mt-2" />
      </Link>
      {item.is_own ? (
        item.kudos_count > 0 && (
          <div className="px-3 pb-3">
            <KudosCount count={item.kudos_count} />
          </div>
        )
      ) : (
        <div className="px-3 pb-2">
          <KudosButton kudos={kudos} />
        </div>
      )}
    </li>
  );
}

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

  const manage = () => navigate(MANAGE_FRIENDS_PATH, { state: { fromFeed: true } });

  let body;
  if (status === "error") {
    body = (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-10 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <p className="font-semibold">Couldn't load the feed</p>
        <Button variant="outline" className="h-11 min-w-[8rem]" onClick={reload}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  } else if (status === "loading") {
    body = (
      <div aria-label="Loading feed" role="status" className="space-y-2">
        {[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}
      </div>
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
          <ul aria-label="Feed" className="space-y-2">
            {items.map((item) => <FeedItem key={item.workout_id} item={item} />)}
          </ul>
        )}
        {next && (
          <div className="mt-4 flex flex-col items-center gap-2">
            {moreError && <p role="alert" className="text-sm text-destructive">Couldn't load more. Try again.</p>}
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
      <header className="mb-5 flex items-end justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-muted-foreground">FitApp</div>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">Friends</h1>
        </div>
        <Button variant="outline" size="sm" className="h-10" onClick={manage}>
          <UsersIcon className="mr-1 h-4 w-4" />
          Manage friends
        </Button>
      </header>
      {body}
    </div>
  );
}

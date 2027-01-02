import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BellIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { getFeed } from "../../api";
import { MANAGE_FRIENDS_PATH } from "../../constants/tabs";
import { Button, buttonVariants } from "../ui/button";
import { LoadError } from "../ui/load-error";
import { useToast } from "../../hooks/use-toast";
import { useCrew } from "../../hooks/useCrew";
import { useFeed } from "../../hooks/useFeed";
import { useInviteLink } from "../../hooks/useInviteLink";
import { useNewsCount } from "../../hooks/useSocialBadge";
import { useStories } from "../../hooks/useStories";
import { FEED_KEY } from "../../utils/keptFriends";
import CrewRow from "../crew/CrewRow";
import ActivitySheet from "./ActivitySheet";
import { FeedList, FeedListSkeleton } from "./FeedPost";
import LoadMore from "./LoadMore";
import ShareInvite from "./ShareInvite";
import StoriesRow from "./StoriesRow";
import StoryViewer, { useStoryStep } from "./StoryViewer";
import { useNav, useSheetState } from "../../contexts/NavigationContext";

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

function FeedSkeleton() {
  return <div aria-label="Loading feed" role="status"><FeedListSkeleton /></div>;
}

/** Friends tab: the Feed of the user's own and friends' workouts, newest first, paged with Load more. */
export default function FeedPage() {
  const nav = useNav();
  const { feed, status, error, reload, more } = useFeed(FEED_KEY, getFeed);
  const story = useStoryStep();
  const stories = useStories({ viewing: story.storyOf != null });
  const crew = useCrew();
  const news = useNewsCount();
  const [activityOpen, setActivityOpen] = useSheetState("activity");
  const { toast } = useToast();
  const [shown, setShown] = useState(status !== "loading"); // what comes above the Feed after this comes calmly
  useEffect(() => { if (status !== "loading") setShown(true); }, [status]);
  const refresh = () => {
    stories.reload();
    return reload();
  };
  /** `friend`: null when the request was gone, perhaps because an earlier try had worked. */
  const onAccepted = async (friend) => {
    if (friend) toast({ title: `You and ${friend.username} are now friends` });
    if (!(await refresh())) toast({ title: "Couldn't refresh the feed" });
  };

  let body;
  if (status === "error") {
    body = <LoadError title="Couldn't load the feed" error={error} onRetry={refresh} />;
  } else if (status === "loading") {
    body = <FeedSkeleton />;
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
          <FeedList items={items} moments={moments} more={!!next} />
        )}
        <LoadMore more={more} />
      </>
    );
  }

  return (
    <div className="container mx-auto max-w-3xl px-4 pt-4 pb-4">
      <header className="mb-5 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Friends</h1>
        {/* px: next to the title there is no room for buttons that grow with the text */}
        <div className="-mr-2 flex shrink-0">
          <Button
            variant="ghost" size="icon" className="h-[44px] w-[44px] rounded-full"
            aria-label="Manage friends" onClick={() => nav.go(MANAGE_FRIENDS_PATH)}
          >
            <UserPlusIcon className="h-[22px] w-[22px]" />
          </Button>
          <Button
            variant="ghost" size="icon" className="relative h-[44px] w-[44px] rounded-full"
            aria-label={news > 0 ? `Activity, ${news} new` : "Activity"} onClick={() => setActivityOpen(true)}
          >
            <BellIcon className="h-[22px] w-[22px]" />
            {news > 0 && (
              <span aria-hidden="true" className="absolute right-[8px] top-[8px] h-[11px] w-[11px] rounded-full border-2 border-background bg-primary" />
            )}
          </Button>
        </div>
      </header>
      <StoriesRow stories={stories} hasFriends={feed?.hasFriends} late={shown} onOpen={story.open} />
      {story.storyOf != null && stories.status !== "loading" && (
        <StoryViewer userId={story.storyOf} stories={stories} onClose={story.close} />
      )}
      <CrewRow crew={crew} canStart={feed ? !!feed.hasFriends : status === "loading" ? undefined : false} late={shown} />
      {body}
      <ActivitySheet
        open={activityOpen} onOpenChange={setActivityOpen} crew={crew} onAccepted={onAccepted} onInvitationAnswered={refresh}
      />
    </div>
  );
}

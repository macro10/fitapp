// A friend's page (/friends/people/:id): the days they trained in the last four weeks, the lifts you both do, and their
// workouts as in the Feed.
// Friends only: for anyone else the server answers 404, as for a user who doesn't exist → "Not available".
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { UserMinusIcon } from "lucide-react";
import { getFriendFeed, getFriendPage, unfriend } from "../../api";
import { useFeed } from "../../hooks/useFeed";
import useGoBack from "../../hooks/useGoBack";
import { useKeptData } from "../../hooks/useKeptData";
import { useToast } from "../../hooks/use-toast";
import { toDateKey } from "../../utils/bodyWeight";
import { friendWeeks } from "../../utils/friendWeeks";
import { dropFriendPage, forgetFriend, friendFeedKey, friendPageKey } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";
import { WeekDayLetters, WeekDays } from "../ui/week-days";
import { ActionMenu } from "../ui/action-menu";
import { Button } from "../ui/button";
import { LoadError } from "../ui/load-error";
import { Card } from "../ui/card";
import { ConfirmSheet } from "../ui/sheet";
import { Skeleton } from "../ui/skeleton";
import { TopBar } from "../ui/top-bar";
import { FeedDays } from "./FeedItem";
import LoadMore from "./LoadMore";
import SharedLifts from "./SharedLifts";

const FEED_PATH = "/friends";

/** The page + `today`, the local date it is for; null when there is none for the viewer. */
async function loadPage(id) {
  if (Number.isNaN(id)) return null;
  const today = toDateKey();
  try {
    return { ...(await getFriendPage(id, today)), today };
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

function Weeks({ weeks, today }) {
  const rows = friendWeeks(weeks, today);
  return (
    <Card className="flex flex-col gap-3 rounded-2xl p-5">
      <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Last four weeks</h2>
      <WeekDayLetters days={rows[rows.length - 1].days} className="self-end" />
      <ul aria-label="Days trained" className="flex flex-col gap-3">
        {rows.map(({ key, label, days, text }) => (
          // With large text the dots go below the week
          <li key={key} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span aria-hidden="true" className="text-sm text-muted-foreground num">{label}</span>
            <span data-testid="week-text" className="sr-only">{text}</span>
            <WeekDays size="sm" days={days} className="ml-auto" />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Menu with Unfriend. The page is forgotten only once it is left: it would load again and find nothing. */
function FriendMenu({ user }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const sending = useRef(false);
  const unfriended = useRef(false);
  const onPage = useRef(false);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
      if (unfriended.current) dropFriendPage(user.id);
    };
  }, [user.id]);

  const doUnfriend = async () => {
    setAsking(false);
    if (sending.current) return;
    sending.current = true;
    const since = keptSince();
    try {
      await unfriend(user.id);
    } catch (err) {
      if (err?.response?.status !== 404) { // 404: not friends any more, as wanted
        sending.current = false;
        if (since === keptSince()) toast({ title: `Couldn't unfriend ${user.username}`, variant: "destructive" });
        return;
      }
    }
    if (since !== keptSince()) return; // logged out meanwhile
    forgetFriend(user.id);
    if (onPage.current) {
      unfriended.current = true;
      navigate(FEED_PATH, { replace: true }); // the page below may be a workout that's theirs
    } else {
      dropFriendPage(user.id);
    }
  };

  return (
    <>
      <ActionMenu items={[{ label: "Unfriend", icon: UserMinusIcon, onSelect: () => setAsking(true) }]} />
      <ConfirmSheet
        open={asking}
        onOpenChange={setAsking}
        icon={UserMinusIcon}
        title={`Unfriend ${user.username}?`}
        description="You'll stop seeing each other's workouts. They won't be notified."
        confirmLabel="Unfriend"
        cancelLabel="Cancel"
        onConfirm={doUnfriend}
      />
    </>
  );
}

function Message({ title, text, action, onAction, ...props }) {
  return (
    <div className="py-16 text-center" {...props}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      <Button className="mt-6 h-11 rounded-xl" onClick={onAction}>{action}</Button>
    </div>
  );
}

function Friend({ id }) {
  const navigate = useNavigate();
  const goBack = useGoBack(FEED_PATH);
  const page = useKeptData(friendPageKey(id), () => loadPage(id), { refreshOnVisible: true });
  const { feed, status: feedStatus, reload: reloadFeed, more } = useFeed(friendFeedKey(id), (n) => getFriendFeed(id, n));

  let body;
  if (page.data === null) {
    body = (
      <Message
        title="Not available" text="You can only open the pages of your friends."
        action="Back to Feed" onAction={() => navigate(FEED_PATH, { replace: true })}
      />
    );
  } else if (page.status === "error" || (page.data && feedStatus === "error")) {
    const retry = () => {
      if (page.status === "error") page.reload();
      if (feedStatus === "error") reloadFeed();
    };
    body = (
      <LoadError title="Couldn't load this page" error={page.error} onRetry={retry} className="py-16" />
    );
  } else if (!page.data || !feed) {
    body = (
      <div role="status" aria-label="Loading friend">
        <Skeleton className="h-[230px] w-full rounded-2xl" />
        <Skeleton className="mb-3 mt-6 h-6 w-24" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    );
  } else {
    body = (
      <>
        <Weeks weeks={page.data.weeks} today={page.data.today} />
        <SharedLifts lifts={page.data.lifts} user={page.data.user} />
        <section aria-labelledby="friend-workouts" className="mt-6">
          <h2 id="friend-workouts" className="mb-3 text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Workouts</h2>
          {feed.items.length === 0
            ? <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No workouts yet.</p>
            : <FeedDays items={feed.items} more={!!feed.next} linkPeople={false} />}
          <LoadMore more={more} />
        </section>
      </>
    );
  }

  const user = page.data?.user;
  return (
    <div className="min-h-screen pb-8">
      <TopBar title={user?.username ?? "Friend"} onBack={goBack} right={user && <FriendMenu user={user} />} />
      <main className="container mx-auto max-w-3xl px-4 pt-4">{body}</main>
    </div>
  );
}

export default function FriendPage() {
  const { id: param } = useParams();
  const id = /^\d+$/.test(param || "") ? Number(param) : NaN;
  return <Friend key={id} id={id} />;
}

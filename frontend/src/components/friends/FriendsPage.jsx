import { useEffect, useRef, useState } from "react";
import { CopyIcon, RotateCcwIcon, UserMinusIcon, UserPlusIcon } from "lucide-react";
import {
  getFriends,
  sendFriendRequest,
  acceptFriendRequest,
  declineFriendRequest,
  cancelFriendRequest,
  unfriend,
  resetInviteLink,
} from "../../api";
import { FRIENDS_KEY, dropActivityRequests, dropFriendPage, forgetFriend } from "../../utils/keptFriends";
import { keptSince } from "../../utils/keptPages";
import CrewLink from "../crew/CrewLink";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { LinkRow } from "../ui/link-card";
import { ConfirmSheet, Sheet, SheetContent } from "../ui/sheet";
import { UserAvatar } from "../ui/user-avatar";
import { TopBar } from "../ui/top-bar";
import { useToast } from "../../hooks/use-toast";
import { useInviteLink } from "../../hooks/useInviteLink";
import { useKeptData } from "../../hooks/useKeptData";
import { PersonName } from "./PersonName";
import ShareInvite from "./ShareInvite";
import { LoadError } from "../ui/load-error";
import { SectionLabel } from "../ui/section-label";
import { useBack, useSheetState } from "../../contexts/NavigationContext";

const apiMessage = (err, fallback) => err?.response?.data?.error?.message || fallback;

const sentMessage = ({ status, user, request }) => {
  if (status === "friends") return `You and ${user.username} are now friends`;
  if (status === "pending") return `You already sent ${request.to.username} a request`;
  return `Request sent to ${request.to.username}`;
};

function Section({ title, count, children }) {
  return (
    <section aria-label={title} className="mb-6">
      <SectionLabel>
        {title}
        {count > 0 && <span className="ml-1">({count})</span>}
      </SectionLabel>
      {children}
    </section>
  );
}

function UserRow({ user, isFriend, children }) {
  return (
    // The actions go below the name when there is no room beside it
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-3 py-2">
      <div className="flex min-w-0 flex-[1_1_8rem] items-center gap-3">
        <UserAvatar user={user} />
        <span className="min-w-0 flex-1 break-words font-medium">
          <PersonName user={user} isFriend={isFriend} area="after:-inset-y-3 after:-left-[3.25rem] after:right-0" />
        </span>
      </div>
      <div className="ml-auto flex max-w-full flex-wrap justify-end gap-2">{children}</div>
    </li>
  );
}

function AddFriendForm({ onSent, listChanged }) {
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { ok, text }

  // a row action (accept, cancel, unfriend…) can make the last message stale
  useEffect(() => { setResult(null); }, [listChanged]);

  const submit = async (e) => {
    e.preventDefault();
    const name = username.trim();
    if (!name || busy) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await sendFriendRequest(name);
      if (res.status === "friends") dropActivityRequests((r) => r.from.id === res.user.id); // they had asked already
      setResult({ ok: true, text: sentMessage(res) });
      setUsername("");
      onSent();
    } catch (err) {
      setResult({ ok: false, text: apiMessage(err, "Couldn't send the request. Try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mb-6">
      <SectionLabel as="label" htmlFor="friend-username" className="block">
        Add by username
      </SectionLabel>
      <div className="flex flex-wrap gap-2">
        <Input
          id="friend-username"
          value={username}
          onChange={(e) => { setUsername(e.target.value); setResult(null); }}
          placeholder="Username"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-[1_1_9rem]"
        />
        <Button type="submit" className="h-auto min-h-[44px] max-w-full whitespace-normal" disabled={busy || !username.trim()}>
          <UserPlusIcon className="mr-1 h-4 w-4" />
          Send request
        </Button>
      </div>
      {result && (
        <p
          role={result.ok ? "status" : "alert"}
          className={result.ok ? "mt-2 text-sm text-muted-foreground" : "mt-2 text-sm text-destructive"}
        >
          {result.text}
        </p>
      )}
    </form>
  );
}

/** Inviting with the Invite Link: share or copy it, reset to kill the old one. */
function InviteCard() {
  const { toast } = useToast();
  const invite = useInviteLink();
  const { url, setLink, copy } = invite;
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false); // said in the sheet, which stays open over the card
  const [confirmReset, setConfirmReset] = useState(false);
  const [aboutOpen, setAboutOpen] = useSheetState("invite-about");
  const resettingRef = useRef(false);

  const reset = async () => {
    setConfirmReset(false);
    if (resettingRef.current) return; // a double tap on confirm must not issue two links
    resettingRef.current = true;
    setResetting(true);
    setResetDone(false);
    try {
      setLink(await resetInviteLink());
      setResetDone(true);
    } catch {
      toast({ title: "Couldn't reset your invite link", variant: "destructive" });
    } finally {
      resettingRef.current = false;
      setResetting(false);
    }
  };

  return (
    <section aria-labelledby="invite-title" className="mb-6">
      <Card className="rounded-2xl p-5 pb-3">
        <h2 id="invite-title" className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">
          Invite a friend
        </h2>
        <div className="mt-3 flex flex-col gap-1">
          <ShareInvite invite={invite}>Share invite link</ShareInvite>
          {invite.status !== "error" && (
            <Button type="button" variant="ghost" className="h-auto min-h-[44px] whitespace-normal" disabled={!url} onClick={copy}>
              <CopyIcon className="mr-1 h-4 w-4" />
              Copy link
            </Button>
          )}
          {/* how the link works and Reset link live in the sheet; the explanation stays reachable when the link failed to load */}
          <LinkRow onOpen={() => { setResetDone(false); setAboutOpen(true); }} title="About invite links"
            className="-mx-5 -mb-3 mt-1 rounded-b-2xl border-t px-5" afterRound="after:rounded-b-2xl"
            linkClassName="text-sm font-medium" />
        </div>
      </Card>
      <Sheet open={aboutOpen} onOpenChange={setAboutOpen}>
        <SheetContent
          title="About invite links"
          footer={(
            <Button type="button" variant="outline" className="min-h-[44px] w-full" disabled={!url || resetting}
              onClick={() => setConfirmReset(true)}>
              Reset link
            </Button>
          )}
        >
          <div className="space-y-2 pb-4 text-[15px] leading-6 text-muted-foreground">
            <p>Anyone who opens your link becomes your friend.</p>
            <p>Shared it too widely? Reset it and share the new one.</p>
            <p role="status" className="font-medium text-foreground">
              {resetDone ? "New link ready. The old one no longer works." : ""}
            </p>
          </div>
        </SheetContent>
      </Sheet>
      <ConfirmSheet
        open={confirmReset}
        onOpenChange={setConfirmReset}
        icon={RotateCcwIcon}
        title="Reset your invite link?"
        description="The old link stops working right away. Friends you already have stay friends."
        confirmLabel="Reset link"
        cancelLabel="Cancel"
        onConfirm={reset}
      />
    </section>
  );
}

/** Manage friends (from the Feed's header): invite, add by exact username, answer requests, unfriend, cancel sent requests. */
export default function FriendsPage() {
  const { toast } = useToast();
  const goBack = useBack("/friends");
  const { data, status, error, reload } = useKeptData(FRIENDS_KEY, getFriends);
  const [busy, setBusy] = useState(() => new Set()); // keys of rows with an action in flight
  const [confirmUnfriend, setConfirmUnfriend] = useState(null);
  const [actions, setActions] = useState(0);
  const main = useRef(null);
  useEffect(() => {
    // The row with the pressed button may be gone
    if (actions > 0 && busy.size === 0 && document.activeElement === document.body) main.current?.focus({ preventScroll: true });
  }, [actions, busy]);

  const setRowBusy = (key, on) =>
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(key); else next.delete(key);
      return next;
    });

  const act = async (key, fn, failTitle) => {
    if (busy.has(key)) return;
    setRowBusy(key, true);
    setActions((n) => n + 1);
    try {
      await fn();
    } catch {
      toast({ title: failTitle, variant: "destructive" });
    } finally {
      if (!(await reload())) toast({ title: "Couldn't refresh your friends", variant: "destructive" });
      setRowBusy(key, false);
    }
  };

  const answerRequest = async (id, send) => {
    try {
      await send(id);
    } catch (err) {
      if (err?.response?.status === 404) dropActivityRequests((r) => r.id === id); // no longer open
      throw err;
    }
    dropActivityRequests((r) => r.id === id);
  };

  const doUnfriend = (user) => {
    setConfirmUnfriend(null);
    const since = keptSince();
    const run = async () => {
      await unfriend(user.id);
      if (since !== keptSince()) return; // logged out meanwhile
      forgetFriend(user.id);
      dropFriendPage(user.id);
    };
    act(`friend-${user.id}`, run, `Couldn't unfriend ${user.username}`);
  };

  const incoming = data?.incoming ?? [];
  let body;
  if (status === "error") {
    body = (
      <LoadError title="Couldn't load your friends" error={error} onRetry={reload} />
    );
  } else if (!data) {
    body = (
      <div aria-label="Loading friends" className="space-y-2">
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </div>
    );
  } else {
    const { friends, outgoing } = data;
    body = (
      <>
        {friends.length > 0 && (
          <Section title="Friends" count={friends.length}>
            <ul className="space-y-2">
              {friends.map((u) => (
                <UserRow key={u.id} user={u} isFriend>
                  <Button
                    className="h-11 px-3 text-muted-foreground"
                    variant="ghost"
                    disabled={busy.has(`friend-${u.id}`)}
                    aria-label={`Unfriend ${u.username}`}
                    onClick={() => setConfirmUnfriend(u)}
                  >
                    Unfriend
                  </Button>
                </UserRow>
              ))}
            </ul>
          </Section>
        )}
        {outgoing.length > 0 && (
          <Section title="Sent" count={outgoing.length}>
            <ul className="space-y-2">
              {outgoing.map((r) => (
                <UserRow key={r.id} user={r.to}>
                  <span className="self-center text-xs text-muted-foreground">Pending</span>
                  <Button
                    className="h-11 px-3"
                    variant="outline"
                    disabled={busy.has(`req-${r.id}`)}
                    aria-label={`Cancel request to ${r.to.username}`}
                    onClick={() => act(`req-${r.id}`, () => cancelFriendRequest(r.id), "Couldn't cancel the request")}
                  >
                    Cancel
                  </Button>
                </UserRow>
              ))}
            </ul>
          </Section>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen pb-8">
      <TopBar title="Manage friends" onBack={goBack} />
      <main ref={main} tabIndex={-1} className="container mx-auto max-w-3xl px-4 pt-4 focus:outline-none">
        <InviteCard />
        <AddFriendForm onSent={reload} listChanged={actions} />
        {incoming.length > 0 && (
          <Section title="Requests" count={incoming.length}>
            <ul className="space-y-2">
              {incoming.map((r) => (
                <UserRow key={r.id} user={r.from}>
                  <Button
                    className="h-11 px-3"
                    disabled={busy.has(`req-${r.id}`)}
                    aria-label={`Accept ${r.from.username}`}
                    onClick={() => act(`req-${r.id}`, () => answerRequest(r.id, acceptFriendRequest), "Couldn't accept the request")}
                  >
                    Accept
                  </Button>
                  <Button
                    className="h-11 px-3"
                    variant="outline"
                    disabled={busy.has(`req-${r.id}`)}
                    aria-label={`Decline ${r.from.username}`}
                    onClick={() => act(`req-${r.id}`, () => answerRequest(r.id, declineFriendRequest), "Couldn't decline the request")}
                  >
                    Decline
                  </Button>
                </UserRow>
              ))}
            </ul>
          </Section>
        )}
        <CrewLink />
        {body}
      </main>
      <ConfirmSheet
        open={!!confirmUnfriend}
        onOpenChange={(open) => { if (!open) setConfirmUnfriend(null); }}
        icon={UserMinusIcon}
        title={confirmUnfriend ? `Unfriend ${confirmUnfriend.username}?` : ""}
        description="You'll stop seeing each other's workouts. They won't be notified."
        confirmLabel="Unfriend"
        cancelLabel="Cancel"
        onConfirm={() => confirmUnfriend && doUnfriend(confirmUnfriend)}
      />
    </div>
  );
}

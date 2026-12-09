import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { UserMinusIcon, UserPlusIcon } from "lucide-react";
import {
  getFriends,
  sendFriendRequest,
  acceptFriendRequest,
  declineFriendRequest,
  cancelFriendRequest,
  unfriend,
} from "../../api";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { ConfirmSheet } from "../ui/sheet";
import { UserAvatar } from "../ui/user-avatar";
import { TopBar } from "../ui/top-bar";
import { useToast } from "../../hooks/use-toast";

const apiMessage = (err, fallback) => err?.response?.data?.error?.message || fallback;

const sentMessage = ({ status, user, request }) => {
  if (status === "friends") return `You and ${user.username} are now friends`;
  if (status === "pending") return `You already sent ${request.to.username} a request`;
  return `Request sent to ${request.to.username}`;
};

function Section({ title, count, children }) {
  return (
    <section aria-label={title} className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-muted-foreground">
        {title}
        {count > 0 && <span className="ml-1">({count})</span>}
      </h2>
      {children}
    </section>
  );
}

function UserRow({ user, children }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2">
      <UserAvatar user={user} />
      <span className="min-w-0 flex-1 truncate font-medium">{user.username}</span>
      <div className="flex shrink-0 gap-2">{children}</div>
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
      <label htmlFor="friend-username" className="mb-2 block text-sm font-semibold text-muted-foreground">
        Add a friend
      </label>
      <div className="flex gap-2">
        <Input
          id="friend-username"
          value={username}
          onChange={(e) => { setUsername(e.target.value); setResult(null); }}
          placeholder="Exact username"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" className="h-11 shrink-0" disabled={busy || !username.trim()}>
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

/** Manage friends (from the Feed's header): add by exact username, incoming / sent requests, friends with unfriend. */
export default function FriendsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  // back to the Feed: pop it when we came from it, else replace (direct link, reload)
  const goBack = () => (location.state?.fromFeed ? navigate(-1) : navigate("/friends", { replace: true }));
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(() => new Set()); // keys of rows with an action in flight
  const [confirmUnfriend, setConfirmUnfriend] = useState(null);
  const [actions, setActions] = useState(0);

  const load = useCallback(async () => {
    try {
      setData(await getFriends());
      setError(false);
      return true;
    } catch {
      setError(true);
      return false;
    }
  }, []);

  useEffect(() => { load(); }, [load]);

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
      if (!(await load())) toast({ title: "Couldn't refresh your friends", variant: "destructive" });
      setRowBusy(key, false);
    }
  };

  const doUnfriend = (user) => {
    setConfirmUnfriend(null);
    act(`friend-${user.id}`, () => unfriend(user.id), `Couldn't unfriend ${user.username}`);
  };

  let body;
  if (!data && error) {
    body = (
      <div className="py-10 text-center">
        <p className="mb-3 text-muted-foreground">Couldn't load your friends.</p>
        <Button variant="outline" onClick={load}>Retry</Button>
      </div>
    );
  } else if (!data) {
    body = (
      <div aria-label="Loading friends" className="space-y-2">
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </div>
    );
  } else {
    const { friends, incoming, outgoing } = data;
    body = (
      <>
        {incoming.length > 0 && (
          <Section title="Requests" count={incoming.length}>
            <ul className="space-y-2">
              {incoming.map((r) => (
                <UserRow key={r.id} user={r.from}>
                  <Button
                    size="sm"
                    disabled={busy.has(`req-${r.id}`)}
                    aria-label={`Accept ${r.from.username}`}
                    onClick={() => act(`req-${r.id}`, () => acceptFriendRequest(r.id), "Couldn't accept the request")}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy.has(`req-${r.id}`)}
                    aria-label={`Decline ${r.from.username}`}
                    onClick={() => act(`req-${r.id}`, () => declineFriendRequest(r.id), "Couldn't decline the request")}
                  >
                    Decline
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
                    size="sm"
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
        <Section title="Friends" count={friends.length}>
          {friends.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              No friends yet. Add one by their username to see each other's workouts.
            </p>
          ) : (
            <ul className="space-y-2">
              {friends.map((u) => (
                <UserRow key={u.id} user={u}>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground"
                    disabled={busy.has(`friend-${u.id}`)}
                    aria-label={`Unfriend ${u.username}`}
                    onClick={() => setConfirmUnfriend(u)}
                  >
                    Unfriend
                  </Button>
                </UserRow>
              ))}
            </ul>
          )}
        </Section>
      </>
    );
  }

  return (
    <div className="min-h-screen pb-8">
      <TopBar title="Manage friends" onBack={goBack} />
      <main className="container mx-auto max-w-3xl px-4 pt-4">
        <AddFriendForm onSent={load} listChanged={actions} />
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

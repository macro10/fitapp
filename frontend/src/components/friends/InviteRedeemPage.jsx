import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Loader2, Link2Off, UserCheck, Users } from "lucide-react";
import { redeemInviteLink } from "../../api";
import { useAuth } from "../../contexts/AuthContext";
import { useNav } from "../../contexts/NavigationContext";
import { Button } from "../ui/button";
import { UserAvatar } from "../ui/user-avatar";
import { keepPendingInvite, clearPendingInvite } from "../../utils/inviteLink";

const MESSAGES = {
  friends: (u) => ({ title: `You and ${u.username} are now friends`, text: "You'll see each other's workouts in Friends." }),
  already_friends: (u) => ({ title: `You're already friends with ${u.username}`, text: "Nothing to do here." }),
  own_link: () => ({ title: "This is your own invite link", text: "Share it with friends so they can add you." }),
  invalid: () => ({ title: "This invite link is no longer valid", text: "Ask your friend to send you a new one." }),
};

/**
 * `/invite/:token`: opening a friend's Invite Link forms the Friendship directly.
 * Logged out → the token is kept (sessionStorage) and redeemed after login / register.
 */
export default function InviteRedeemPage() {
  const { token } = useParams();
  const { isAuthenticated } = useAuth();
  const nav = useNav();
  const [result, setResult] = useState(null); // { status, user }
  const [failed, setFailed] = useState(false);
  const started = useRef(null);

  // kept until a definitive answer, so login / register or a session-expiry bounce to /auth doesn't lose it
  useEffect(() => { if (token) keepPendingInvite(token); }, [token]);

  const redeem = useCallback(async () => {
    setFailed(false);
    try {
      const res = await redeemInviteLink(token);
      clearPendingInvite();
      setResult(res);
    } catch {
      setFailed(true);
    }
  }, [token]);

  useEffect(() => {
    if (!isAuthenticated || started.current === token) return;
    started.current = token;
    redeem();
  }, [isAuthenticated, token, redeem]);

  if (!isAuthenticated) return <Navigate to="/auth" replace />;

  let body;
  if (failed) {
    body = (
      <>
        <p className="text-lg font-semibold">Couldn't open the invite</p>
        <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
        <Button className="mt-4 h-12 w-full" onClick={redeem}>Retry</Button>
      </>
    );
  } else if (!result) {
    body = (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        Opening invite…
      </p>
    );
  } else {
    const { status, user } = result;
    const msg = (MESSAGES[status] || MESSAGES.invalid)(user);
    const Icon = status === "invalid" ? Link2Off : status === "own_link" ? Users : UserCheck;
    body = (
      <>
        {user && status !== "own_link" ? (
          <UserAvatar user={user} className="h-16 w-16 text-xl" />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
            <Icon className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          </div>
        )}
        <p role="status" className="text-lg font-semibold">{msg.title}</p>
        <p className="text-sm text-muted-foreground">{msg.text}</p>
      </>
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-background px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-[env(safe-area-inset-top,0px)]">
      <div className="flex w-full max-w-sm flex-col items-center gap-2 text-center">
        {body}
        {(result || failed) && (
          <Button
            variant={failed ? "outline" : "default"}
            className="mt-4 h-12 w-full"
            onClick={() => { clearPendingInvite(); nav.replace("/friends"); }}
          >
            Go to Friends
          </Button>
        )}
      </div>
    </div>
  );
}

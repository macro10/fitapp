import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { acceptFriendRequest, declineFriendRequest } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { useSubmit } from "../../hooks/useSubmit";
import { MANAGE_FRIENDS_PATH } from "../../constants/tabs";
import { Button, buttonVariants } from "../ui/button";
import { Card } from "../ui/card";
import { AboveFeed } from "./AboveFeed";

const SHOWN = 2;

function FriendRequest({ request: { id, from }, onAccepted, onGone }) {
  const { toast } = useToast();
  const { saving, error, submit } = useSubmit();
  const pressed = useRef(null);
  useEffect(() => { if (error && !saving) pressed.current?.focus(); }, [error, saving]); // it was disabled meanwhile

  const answer = (button, send, onDone) => {
    pressed.current = button;
    return submit(() => settle(send, onDone));
  };
  const settle = async (send, onDone) => {
    try {
      await send(id);
      onDone?.(from);
    } catch (err) {
      if (err?.response?.status !== 404) throw err;
      toast({ title: "This request is no longer open" });
      onDone?.(null);
    }
    onGone(id);
  };

  return (
    <Card className="rounded-2xl p-5 pb-3">
      <h2 className="break-words text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">
        {`${from.username} wants to be friends`}
      </h2>
      {error && <p role="alert" className="mt-2 text-sm">That didn't go through. Try again.</p>}
      <div className="mt-3 flex flex-col gap-1">
        <Button
          type="button" className="h-11" disabled={saving} aria-label={`Accept ${from.username}`}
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
    </Card>
  );
}

/**
 * Incoming Friend Requests above the Feed: the first two, the rest on Manage friends.
 * `friendRequests`: what useFriendRequests gives. `onAccepted(user)`: null when the request was gone. `held`, `late`: see AboveFeed.
 */
export default function FriendRequests({ friendRequests: { requests, status, reload, remove }, onAccepted, held, late }) {
  const section = useRef(null);
  const more = requests.length - SHOWN;

  const onGone = (id) => {
    remove(id);
    section.current?.focus(); // the buttons that had it are gone
  };

  let content = null;
  if (status === "error") {
    content = (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-2">
        <span className="min-w-0 text-sm text-muted-foreground">Couldn't load your friend requests.</span>
        <Button type="button" variant="ghost" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  } else if (requests.length > 0) {
    content = (
      <>
        {requests.slice(0, SHOWN).map((request) => (
          <FriendRequest key={request.id} request={request} onAccepted={onAccepted} onGone={onGone} />
        ))}
        {more > 0 && (
          <Link
            to={MANAGE_FRIENDS_PATH}
            aria-label={`${more} more friend ${more === 1 ? "request" : "requests"}`}
            className={buttonVariants({ variant: "ghost", className: "h-11 text-muted-foreground" })}
          >
            {more} more
          </Link>
        )}
      </>
    );
  }

  return <AboveFeed ref={section} label="Friend requests" held={held} late={late}>{content}</AboveFeed>;
}

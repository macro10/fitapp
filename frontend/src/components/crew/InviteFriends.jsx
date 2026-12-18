import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { getFriends, inviteToCrew, withdrawCrewInvitation } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { useKeptData } from "../../hooks/useKeptData";
import { useSubmit } from "../../hooks/useSubmit";
import { crewErrorText } from "../../utils/crew";
import { Button, buttonVariants } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { UserAvatar } from "../ui/user-avatar";
import { SectionLabel } from "../ui/section-label";

function FriendRow({ user, invited, change }) {
  const { toast } = useToast();
  const { saving, submit } = useSubmit();
  const toggle = () => {
    if (saving) return;
    submit(async () => {
      try {
        await change((today) => (invited ? withdrawCrewInvitation : inviteToCrew)(user.id, today));
      } catch (err) {
        const action = invited ? "withdraw the invitation" : `invite ${user.username}`;
        toast({ title: crewErrorText(err, `Couldn't ${action}. Try again.`) });
      }
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2">
      <UserAvatar user={user} />
      <span className="min-w-0 flex-1 basis-20 truncate font-medium">{user.username}</span>
      <Button
        type="button" variant={invited ? "ghost" : "outline"} className="ml-auto h-11 min-w-[5.5rem] shrink-0"
        aria-pressed={invited} aria-label={`Invite ${user.username}`} onClick={toggle}
      >
        {invited && <Check aria-hidden="true" className="text-primary" />}
        {invited ? "Invited" : "Invite"}
      </Button>
    </li>
  );
}

/** The user's friends who aren't in the Crew, each with Invite; tapping Invited withdraws. */
export default function InviteFriends({ crew, change }) {
  const { data, status, reload } = useKeptData("friends", getFriends);
  const members = new Set(crew.members.map((m) => m.user.id));
  const invited = new Set(crew.invited.map((u) => u.id));
  const friends = data?.friends.filter((f) => !members.has(f.id));

  let body;
  if (status === "error") {
    body = (
      <div className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
        <span className="text-sm text-muted-foreground">Couldn't load your friends.</span>
        <Button type="button" variant="outline" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  } else if (!data) {
    body = <div role="status" aria-label="Loading friends"><Skeleton className="h-[62px] w-full rounded-xl" /></div>;
  } else if (friends.length === 0) {
    body = (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center">
        <p className="text-sm text-muted-foreground">
          {data.friends.length > 0 ? "All your friends are in this crew." : "You can invite anyone who is your friend here."}
        </p>
        <Link to="/friends/manage" className={buttonVariants({ variant: "outline", className: "h-11" })}>Add friends</Link>
      </div>
    );
  } else {
    body = (
      <ul className="space-y-2">
        {friends.map((f) => <FriendRow key={f.id} user={f} invited={invited.has(f.id)} change={change} />)}
      </ul>
    );
  }
  return (
    <section aria-label="Invite friends">
      <SectionLabel>Invite friends</SectionLabel>
      {body}
    </section>
  );
}

import { acceptCrewInvitation, declineCrewInvitation } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { useSubmit } from "../../hooks/useSubmit";
import { CREW_PRIVACY, crewErrorText } from "../../utils/crew";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

function CrewInvitation({ invitation: { crew, from }, change, reload, onAnswered }) {
  const { toast } = useToast();
  const { saving, error, submit } = useSubmit();

  const answer = (request) => submit(async () => {
    try {
      await change((today) => request(crew.id, today));
      onAnswered();
    } catch (err) {
      if (err?.response?.status !== 404) throw err;
      toast({ title: "This invitation is no longer open" });
      await reload();
      onAnswered();
    }
  });

  return (
    <Card className="rounded-2xl p-5 pb-3">
      <h2 className="break-words text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">
        {`${from.username} invited you to ${crew.name}`}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{CREW_PRIVACY}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm">{crewErrorText(error, "That didn't go through. Try again.")}</p>
      )}
      <div className="mt-3 flex flex-col gap-1">
        <Button
          type="button" className="h-11" disabled={saving} aria-label={`Join ${crew.name}`}
          onClick={() => answer(acceptCrewInvitation)}
        >
          Join
        </Button>
        <Button
          type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={saving}
          aria-label={`Not now, ${crew.name}`} onClick={() => answer(declineCrewInvitation)}
        >
          Not now
        </Button>
      </div>
    </Card>
  );
}

/** Invitations to join a Crew. `onAnswered()` once one is gone, with the buttons that had the focus. */
export default function CrewInvitations({ invitations, ...actions }) {
  return invitations.map((invitation) => (
    <CrewInvitation key={invitation.crew.id} invitation={invitation} {...actions} />
  ));
}

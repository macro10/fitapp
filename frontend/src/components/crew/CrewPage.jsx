import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOutIcon } from "lucide-react";
import { leaveCrew, renameCrew, startCrew } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { useCrew } from "../../hooks/useCrew";
import useGoBack from "../../hooks/useGoBack";
import { CREW_PRIVACY } from "../../utils/crew";
import { Button } from "../ui/button";
import { ConfirmSheet } from "../ui/sheet";
import { Skeleton } from "../ui/skeleton";
import { TopBar } from "../ui/top-bar";
import { PageChallenge } from "./Challenge";
import CrewInvitations from "./CrewInvitations";
import CrewNameForm from "./CrewNameForm";
import InviteFriends from "./InviteFriends";
import ProposeChallenge from "./ProposeChallenge";

const leaveText = (crew) =>
  crew.members.length === 1
    ? `You're the last one here, so ${crew.name} ends when you leave.`
    : "You stop seeing each other's days. To come back, you need a new invitation.";

function LeaveCrew({ crew, change }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const onPage = useRef(false);
  useEffect(() => {
    onPage.current = true;
    return () => { onPage.current = false; };
  }, []);

  const leave = async () => {
    setAsking(false);
    setLeaving(true);
    try {
      await change((today) => leaveCrew(today).then((overview) => {
        if (onPage.current) navigate("/friends", { replace: true }); // the user may have left the page already
        return overview;
      }));
    } catch {
      toast({ title: `Couldn't leave ${crew.name}. Try again.` });
      setLeaving(false);
    }
  };

  return (
    <>
      <Button
        type="button" variant="ghost" className="h-11 self-center text-muted-foreground" disabled={leaving}
        onClick={() => setAsking(true)}
      >
        Leave crew
      </Button>
      <ConfirmSheet
        open={asking}
        onOpenChange={setAsking}
        icon={LogOutIcon}
        title={`Leave ${crew.name}?`}
        description={leaveText(crew)}
        confirmLabel="Leave crew"
        cancelLabel="Stay"
        onConfirm={leave}
      />
    </>
  );
}

/** The user's Crew: its challenge, invite friends, rename, leave. Without one: start one, or answer an invitation. */
export default function CrewPage() {
  const { toast } = useToast();
  const goBack = useGoBack("/friends");
  const { data, status, reload, change } = useCrew();
  const main = useRef(null);
  const focusMain = () => main.current?.focus(); // what was pressed is gone
  const crew = data?.crew;

  const start = async (name) => {
    await change((today) => startCrew(name, today));
    focusMain();
  };
  const rename = async (name) => {
    await change((today) => renameCrew(name, today));
    toast({ title: "Name saved" });
    focusMain(); // the form starts anew with the saved name
  };

  let body;
  if (status === "error") {
    body = (
      <div role="alert" className="py-10 text-center">
        <p className="mb-3 text-muted-foreground">Couldn't load your crew.</p>
        <Button type="button" variant="outline" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  } else if (!data) {
    body = (
      <div role="status" aria-label="Loading crew" className="space-y-2">
        <Skeleton className="h-[62px] w-full rounded-xl" />
        <Skeleton className="h-[62px] w-full rounded-xl" />
      </div>
    );
  } else {
    body = (
      <>
        <CrewInvitations invitations={data.invitations} change={change} reload={reload} onAnswered={focusMain} />
        {crew ? (
          <>
            {crew.challenge && (
              <PageChallenge
                key={crew.challenge.id} challenge={crew.challenge} weekStartsOn={crew.week_starts_on}
                change={change} reload={reload} onDone={focusMain}
              />
            )}
            <ProposeChallenge crew={crew} change={change} reload={reload} />
            <InviteFriends crew={crew} change={change} />
            <CrewNameForm key={crew.name} formKey={`crew-${crew.id}`} name={crew.name} submitLabel="Save" onSave={rename} />
            <LeaveCrew crew={crew} change={change} />
          </>
        ) : (
          <div>
            <CrewNameForm key="new" formKey="crew-new" submitLabel="Start crew" onSave={start} />
            <p className="mt-3 text-sm text-muted-foreground">You can invite friends next. {CREW_PRIVACY}</p>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen pb-8">
      <TopBar title={crew ? crew.name : data ? "Start a crew" : "Crew"} onBack={goBack} />
      <main ref={main} tabIndex={-1} className="container mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-4 focus:outline-none">
        {body}
      </main>
    </div>
  );
}

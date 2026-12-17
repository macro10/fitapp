import { useRef } from "react";
import { Link } from "react-router-dom";
import { dismissCrewStart } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { useSubmit } from "../../hooks/useSubmit";
import { CREW_PATH } from "../../utils/crew";
import { Button, buttonVariants } from "../ui/button";
import { Card } from "../ui/card";
import CrewInvitations from "./CrewInvitations";
import CrewWeek from "./CrewWeek";

function StartCrewCard({ onDismissed }) {
  const { toast } = useToast();
  const { saving, submit } = useSubmit();
  const dismiss = () => submit(async () => {
    try {
      await dismissCrewStart();
      onDismissed();
    } catch {
      toast({ title: "Couldn't save that. Try again." });
    }
  });
  return (
    <Card className="rounded-2xl p-5 pb-3">
      <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">Train as a crew</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Up to 8 people who see which days each other trained this week.
      </p>
      <div className="mt-3 flex flex-col gap-1">
        <Link to={CREW_PATH} className={buttonVariants({ variant: "outline", className: "h-11" })}>Start a crew</Link>
        <Button type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={saving} onClick={dismiss}>
          Not now
        </Button>
      </div>
    </Card>
  );
}

/**
 * Top of the Friends tab: the Crew's week, invitations to one, or a quiet card to start one; often nothing.
 * `crew`: what useCrew gives. `late`: the Feed was already showing when the answer came, so it opens calmly.
 */
export default function CrewCard({ crew: { data, status, reload, setData, change }, late = false }) {
  const section = useRef(null);
  const focusSection = () => section.current?.focus();

  let content = null;
  if (status === "error") {
    content = (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-2">
        <span className="text-sm text-muted-foreground">Couldn't load your crew.</span>
        <Button type="button" variant="ghost" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  } else if (data && (data.crew || data.invitations.length > 0 || data.suggest_start)) {
    const { crew, invitations, suggest_start, today } = data;
    content = (
      <>
        <CrewInvitations invitations={invitations} change={change} reload={reload} onAnswered={focusSection} />
        {crew && <CrewWeek crew={crew} today={today} />}
        {!crew && invitations.length === 0 && suggest_start && (
          <StartCrewCard
            onDismissed={() => {
              setData((shown) => ({ ...shown, suggest_start: false }));
              focusSection(); // "Not now" is gone after this
            }}
          />
        )}
      </>
    );
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label="Crew"
      className={`grid focus:outline-none ${late ? "transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none" : ""} ${content ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
    >
      {status === "loading" && <span role="status" className="sr-only">Loading crew</span>}
      {content && (
        // The padding keeps the cards' shadow from being cut off
        <div className={`-mx-2 flex min-h-0 flex-col gap-3 overflow-hidden px-2 pb-4 ${late ? "duration-300 animate-in fade-in-0 motion-reduce:animate-none" : ""}`}>
          {content}
        </div>
      )}
    </section>
  );
}

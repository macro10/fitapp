import { useState } from "react";
import { LogOutIcon, Undo2 } from "lucide-react";
import { hideChallenge, joinChallenge, leaveChallenge, takeBackChallenge } from "../../api";
import { useChallengeChange } from "../../hooks/useChallengeChange";
import { challengeLines, challengeTitle } from "../../utils/crewChallenge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { ConfirmSheet } from "../ui/sheet";

// Large text wraps instead of running out of the card
const buttonClass = "h-auto min-h-[44px] whitespace-normal px-3 aria-disabled:opacity-50";

function ChallengeText({ as: Title = "p", challenge, weekStartsOn }) {
  const { lines, bar } = challengeLines(challenge, weekStartsOn);
  return (
    <div className="min-w-0">
      <Title className="break-words text-[0.9375rem] font-medium leading-6 tracking-normal md:text-[0.9375rem]">
        {challengeTitle(challenge)}
      </Title>
      <div className="flex flex-wrap justify-between gap-x-3">
        {lines.map((line) => <p key={line} className="text-sm tabular-nums text-muted-foreground">{line}</p>)}
      </div>
      {bar !== null && (
        <div aria-hidden="true" data-testid="challenge-bar" className="mt-2 h-[6px] overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${bar * 100}%` }} />
        </div>
      )}
    </div>
  );
}

function JoinButton({ challenge, busy, run }) {
  return (
    <Button
      type="button" variant="outline" className={`${buttonClass} flex-1`} aria-label="Join challenge" aria-disabled={busy}
      onClick={() => run((today) => joinChallenge(challenge.id, today), "Couldn't join. Try again.")}
    >
      Join
    </Button>
  );
}

/** In the Crew card, which is one big link: the buttons lie above it. */
export function CardChallenge({ challenge, weekStartsOn, ...actions }) {
  const { busy, run } = useChallengeChange(actions);
  return (
    <div className="flex flex-col gap-3">
      <ChallengeText challenge={challenge} weekStartsOn={weekStartsOn} />
      {!challenge.is_in && (
        <div className="relative z-10 flex flex-wrap gap-2">
          <JoinButton challenge={challenge} busy={busy} run={run} />
          <Button
            type="button" variant="ghost" className={`${buttonClass} flex-1 text-muted-foreground`}
            aria-label="Not now, challenge" aria-disabled={busy}
            onClick={() => run((today) => hideChallenge(challenge.id, today), "Couldn't save that. Try again.")}
          >
            Not now
          </Button>
        </div>
      )}
    </div>
  );
}

const TAKE_BACK = {
  label: "Take it back",
  icon: Undo2,
  title: "Take the challenge back?",
  description: () => "Nobody else is in yet. It goes away for the whole crew.",
  request: takeBackChallenge,
  failed: "Couldn't take it back. Try again.",
};
const LEAVE = {
  label: "Leave challenge",
  icon: LogOutIcon,
  title: "Leave the challenge?",
  description: ({ members }) => (
    members === 1
      ? "You're the last one in, so the challenge ends when you leave."
      : "Your workouts no longer count toward it. Joining again is only possible until Thursday."
  ),
  request: leaveChallenge,
  failed: "Couldn't leave the challenge. Try again.",
};

function GetOut({ challenge, busy, run }) {
  const [asking, setAsking] = useState(false);
  const way = challenge.can_take_back ? TAKE_BACK : LEAVE;
  const ask = (event) => {
    if (busy) return;
    event.currentTarget.focus(); // Safari doesn't on a tap, and the sheet gives the focus back to it
    setAsking(true);
  };
  return (
    <>
      <Button
        type="button" variant="ghost" className={`${buttonClass} self-center text-muted-foreground`} aria-disabled={busy}
        onClick={ask}
      >
        {way.label}
      </Button>
      <ConfirmSheet
        open={asking}
        onOpenChange={setAsking}
        icon={way.icon}
        title={way.title}
        description={way.description(challenge)}
        confirmLabel={way.label}
        cancelLabel="Keep it"
        onConfirm={() => run((today) => way.request(challenge.id, today), way.failed)}
      />
    </>
  );
}

/** On the crew page: also one the user said "Not now" to, and the ways out. */
export function PageChallenge({ challenge, weekStartsOn, ...actions }) {
  const { busy, run } = useChallengeChange(actions);
  return (
    <Card className="flex flex-col gap-3 rounded-2xl p-5">
      <ChallengeText as="h2" challenge={challenge} weekStartsOn={weekStartsOn} />
      {challenge.can_join && <div className="flex"><JoinButton challenge={challenge} busy={busy} run={run} /></div>}
      {(challenge.can_leave || challenge.can_take_back) && <GetOut challenge={challenge} busy={busy} run={run} />}
    </Card>
  );
}

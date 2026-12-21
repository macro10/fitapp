import { useId, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { proposeChallenge } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { crewErrorText } from "../../utils/crew";
import { CHALLENGE_GROUPS, challengeUnit, nextAmount, weekName, weekText } from "../../utils/crewChallenge";
import { Button } from "../ui/button";
import { ChoiceGroup } from "../ui/choice-group";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, sheetButtonClass } from "../ui/sheet";
import { SectionLabel } from "../ui/section-label";

const KINDS = [
  { kind: "days", name: "Days for everyone", about: "Each person in it trains this many days." },
  { kind: "sets", name: "Sets together", about: "Everyone's sets for one muscle group add up." },
];
function AmountStepper({ kind, amount, muscleGroup, onChange }) {
  const step = (direction, label, Icon) => {
    const next = nextAmount(kind, amount, direction);
    return (
      <Button
        type="button" variant="secondary" className="h-[48px] w-[48px] shrink-0 rounded-xl p-0 aria-disabled:opacity-50"
        aria-label={`${label} ${kind}`} aria-disabled={next === amount} onClick={() => onChange(next)}
      >
        <Icon aria-hidden="true" />
      </Button>
    );
  };
  return (
    <div className="flex items-center justify-between gap-2">
      {step(-1, "Fewer", Minus)}
      <output aria-label="Amount" className="flex min-w-0 flex-col items-center text-center">
        <span className="text-[1.75rem] font-bold leading-9 tabular-nums">{amount}</span>{" "}
        <span className="text-sm text-muted-foreground">{challengeUnit({ kind, amount, muscle_group: muscleGroup })}</span>
      </output>
      {step(1, "More", Plus)}
    </div>
  );
}

/** "Propose a challenge" and its sheet. Stays on the page without a week to propose for, so the sheet can close. */
export default function ProposeChallenge({ crew, change, reload }) {
  const { toast } = useToast();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("days");
  const [amounts, setAmounts] = useState({ days: 3, sets: 100 });
  const [muscleGroup, setMuscleGroup] = useState("legs");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const sent = useRef(false); // from the first tap until it failed or the sheet is opened anew

  const week = useRef(null); // the last one known: the sheet still says it when that week is taken
  if (crew.can_propose_for) week.current = crew.can_propose_for;

  const show = (event) => {
    event.currentTarget.focus(); // Safari doesn't on a tap, and the sheet gives the focus back to it
    sent.current = false;
    setError(null);
    setOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setError(null);
    const name = weekName(week.current, crew.week_starts_on);
    try {
      await change((today) => proposeChallenge(
        { kind, amount: amounts[kind], muscle_group: kind === "sets" ? muscleGroup : null }, today
      ));
      setOpen(false);
      toast({ title: `Challenge set for ${name}` });
    } catch (err) {
      sent.current = false;
      setError(crewErrorText(err, "Couldn't propose it. Try again."));
      if (err?.response) reload(); // another one may have been first
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {crew.can_propose_for && (
        <Button type="button" variant="outline" className="h-auto min-h-[44px] whitespace-normal px-3" onClick={show}>
          Propose a challenge
        </Button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Propose a challenge</SheetTitle>
            <SheetDescription>{week.current && weekText(week.current, crew.week_starts_on)}</SheetDescription>
          </SheetHeader>
          <form onSubmit={submit} className="flex flex-col gap-4 px-0.5">
            <div>
              <SectionLabel as="p" id={`${formId}-kind`}>Kind of challenge</SectionLabel>
              <ChoiceGroup
                labelId={`${formId}-kind`}
                value={kind}
                onChange={setKind}
                options={KINDS.map((option) => ({ value: option.kind, label: option.name, description: option.about }))}
                groupClassName="grid-cols-1 rounded-xl [&>button]:items-start [&>button]:px-4 [&>button]:py-3 [&>button]:text-left"
              />
            </div>
            {kind === "sets" && (
              <div>
                <SectionLabel as="p" id={`${formId}-group`}>Muscle group</SectionLabel>
                <ChoiceGroup
                  labelId={`${formId}-group`}
                  variant="chips"
                  value={muscleGroup}
                  onChange={setMuscleGroup}
                  options={CHALLENGE_GROUPS.map((group) => ({ value: group, label: <span className="capitalize">{group}</span>, ariaLabel: group }))}
                />
              </div>
            )}
            <div>
              <SectionLabel as="p" aria-hidden="true">Target</SectionLabel>
              <AmountStepper
                kind={kind} amount={amounts[kind]} muscleGroup={muscleGroup}
                onChange={(amount) => setAmounts((all) => ({ ...all, [kind]: amount }))}
              />
            </div>
            <SheetFooter className="pt-0">
              {error && <p role="alert" className="text-sm">{error}</p>}
              <Button type="submit" className={`${sheetButtonClass} aria-disabled:opacity-50`} aria-disabled={busy}>Propose</Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
    </>
  );
}

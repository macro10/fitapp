import { dismissRecap } from "../../api";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useSubmit } from "../../hooks/useSubmit";
import { useToast } from "../../hooks/use-toast";
import { toDateKey } from "../../utils/bodyWeight";
import { leadLine, recapPath } from "../../utils/recap";
import { Button } from "../ui/button";
import { LinkCard } from "../ui/link-card";

/** "Your week" on Home: its best thing in one line. `card`: the /api/recaps/card/ response. */
export default function RecapCard({ card, onDismissed }) {
  const unit = useWeightUnit();
  const { toast } = useToast();
  const { saving, submit } = useSubmit();
  const dismiss = () => !saving && submit(async () => {
    try {
      await dismissRecap(card.starts_on, toDateKey());
      onDismissed();
    } catch {
      toast({ title: "Couldn't save that. Try again." });
    }
  });
  return (
    <LinkCard
      to={recapPath(card.starts_on)}
      title="Your week"
      titleAs="h2"
      className="gap-2 py-3 pl-5 pr-2"
      linkClassName="text-[17px] leading-6"
      actions={
        // Not `disabled` while saving: that would lose the keyboard focus
        <Button type="button" variant="ghost" className="h-11 text-muted-foreground aria-disabled:opacity-50" aria-disabled={saving} onClick={dismiss}>
          Not now
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{leadLine(card.lead, unit)}</p>
    </LinkCard>
  );
}

import { Link } from "react-router-dom";
import { dismissRecap } from "../../api";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useSubmit } from "../../hooks/useSubmit";
import { useToast } from "../../hooks/use-toast";
import { toDateKey } from "../../utils/bodyWeight";
import { leadLine, recapPath } from "../../utils/recap";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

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
    <Card className="relative flex items-center gap-2 rounded-2xl py-3 pl-5 pr-2 transition-colors hover:bg-muted/40">
      <div className="min-w-0 flex-1">
        <h2 className="text-[17px] font-semibold leading-6 tracking-normal md:text-[17px]">
          <Link
            to={recapPath(card.starts_on)}
            className="focus-visible:outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            Your week
          </Link>
        </h2>
        <p className="text-sm text-muted-foreground">{leadLine(card.lead, unit)}</p>
      </div>
      {/* Above the link that covers the card. Not `disabled` while saving: that would lose the keyboard focus */}
      <Button type="button" variant="ghost" className="relative z-10 h-11 shrink-0 text-muted-foreground aria-disabled:opacity-50" aria-disabled={saving} onClick={dismiss}>
        Not now
      </Button>
    </Card>
  );
}

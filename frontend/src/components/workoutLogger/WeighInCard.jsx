// Inline weigh-in on a Bodyweight Exercise's screen when the user has no Body Weight Entry on or before
// today: the Body weight page's quick-add wheels (today, preference unit) with Save and Skip.
import { useState } from "react";
import { Scale } from "lucide-react";
import { Button } from "../ui/button";
import { BodyWeightWheels, toReadout } from "../BodyWeightWheels";

export function WeighInCard({ unit, initialWeight, onSave, onSkip }) {
  const [weight, setWeight] = useState(() => toReadout(initialWeight));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(Number(weight));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="Log your body weight" data-testid="weigh-in-card"
      className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <Scale className="h-4 w-4" aria-hidden="true" />
          Your body weight
        </h2>
        <span className="rounded-full border bg-background px-3 py-1 text-sm font-medium">Today</span>
      </div>
      <p className="text-sm text-muted-foreground">Log it once so your sets count it.</p>
      <div className="flex items-baseline justify-center gap-1.5">
        <span className="text-3xl font-bold tabular-nums" data-testid="weigh-in-readout">{weight}</span>
        <span className="text-lg font-medium text-muted-foreground">{unit}</span>
      </div>
      <BodyWeightWheels weight={weight} unit={unit} onChange={(n) => setWeight(toReadout(n))} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-11 rounded-xl" onClick={onSkip} disabled={saving}>Skip</Button>
        <Button className="h-11 rounded-xl" onClick={save} disabled={saving}>Save</Button>
      </div>
    </section>
  );
}

import { useId, useState } from "react";
import { useFormMemory } from "../../../hooks/useFormMemory";
import { useSubmit } from "../../../hooks/useSubmit";
import { breakDatesText, breakErrorText, breakStarts, weekCount } from "../../../utils/habitGoal";
import { Button } from "../../ui/button";
import { ChoiceGroup } from "../../ui/choice-group";

/**
 * Plan a Break (start and length), or with `current` change the length of that one.
 * `lengths`: the weeks to choose from. `onSave(startsOn, weeks)` rejects on failure: the choice stays.
 */
export default function BreakForm({ today, current, lengths, onSave, onSaving, onBack }) {
  const [starts] = useState(() => breakStarts(today));
  const [{ startsOn, weeks }, change, { forget }] = useFormMemory(`break:${current?.id ?? `new:${today}`}`, {
    startsOn: current?.starts_on ?? starts[1].value, // next week
    weeks: current?.weeks ?? 1,
  });
  const { saving, error, submit } = useSubmit(onSaving);
  const id = useId();

  return (
    <div className="flex flex-col gap-4">
      {!current && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">Starts</label>
          <select
            id={id}
            value={startsOn}
            disabled={saving}
            onChange={(e) => change({ startsOn: e.target.value })}
            className="h-12 w-full rounded-xl bg-muted px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {starts.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span aria-hidden="true" className="text-sm font-medium">Weeks</span>
        <ChoiceGroup
          label="Weeks" labelHidden variant="chips" size="lg" value={weeks} onChange={(n) => change({ weeks: n })} disabled={saving}
          options={lengths.map((n) => ({ value: n, label: String(n), ariaLabel: weekCount(n) }))} groupClassName="grid grid-cols-4 gap-1.5"
        />
      </div>
      <p aria-live="polite" className="text-[15px] leading-[21px] text-muted-foreground">{breakDatesText(startsOn, weeks)}</p>
      {error && <p role="alert" className="text-sm leading-5 text-muted-foreground">{breakErrorText(error)}</p>}
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          className="h-12 w-full rounded-xl text-base font-semibold"
          disabled={saving || weeks === current?.weeks}
          onClick={() => submit(async () => {
            await onSave(startsOn, weeks);
            forget();
          })}
        >
          {current ? "Save" : "Plan break"}
        </Button>
        <Button type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={saving} onClick={onBack}>Back</Button>
      </div>
    </div>
  );
}

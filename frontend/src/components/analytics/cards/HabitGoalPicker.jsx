import { useState } from "react";
import { Button } from "../../ui/button";

const OPTIONS = [1, 2, 3, 4, 5, 6, 7];

/**
 * Days a week, 1-7. `onSave(days)`, `onRemove()` (optional) reject on failure: the choice stays for another try.
 * `onSaving(bool)` (optional) tells when a save is in flight. `children`: an extra action under the buttons.
 */
export default function HabitGoalPicker({ initial, onSave, onRemove, onSaving, children }) {
  const [days, setDays] = useState(initial ?? null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (action) => {
    setSaving(true);
    onSaving?.(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
      onSaving?.(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* The gaps are inside the buttons, to keep the targets wide; two rows where seven would be too narrow */}
      <div role="group" aria-label="Days a week" className="-mx-[3px] grid grid-cols-4 gap-y-1.5 min-[375px]:grid-cols-7">
        {OPTIONS.map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} ${n === 1 ? "day" : "days"} a week`}
            aria-pressed={n === days}
            disabled={saving}
            onClick={() => setDays(n)}
            className="group min-h-[52px] px-[3px] focus-visible:outline-none"
          >
            <span
              className={`flex h-[52px] items-center justify-center rounded-xl text-lg font-semibold tabular-nums transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background ${
                n === days ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"
              }`}
            >
              {n}
            </span>
          </button>
        ))}
      </div>
      {failed && <p role="alert" className="text-sm leading-5 text-muted-foreground">Couldn't save. Please try again.</p>}
      <Button
        type="button"
        className="h-12 w-full rounded-xl text-base font-semibold"
        disabled={saving || days === null}
        onClick={() => submit(() => onSave(days))}
      >
        {days === null ? "Set goal" : `Aim for ${days} a week`}
      </Button>
      {onRemove && (
        <Button type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={saving} onClick={() => submit(onRemove)}>
          Remove goal
        </Button>
      )}
      {children}
    </div>
  );
}

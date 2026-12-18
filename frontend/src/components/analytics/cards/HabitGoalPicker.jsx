import { useFormMemory } from "../../../hooks/useFormMemory";
import { useSubmit } from "../../../hooks/useSubmit";
import { Button } from "../../ui/button";
import NumberChoice from "./NumberChoice";

const OPTIONS = [1, 2, 3, 4, 5, 6, 7];

const Plain = ({ children }) => children;

/**
 * Days a week, 1-7. `onSave(days)`, `onRemove()` (optional) reject on failure: the choice stays for another try.
 * `onSaving(bool)` (optional) tells when a save is in flight; `disabled`: another one is.
 * `children`: an extra action under the buttons. `Actions`: wraps the error and buttons (a sheet's pinned footer).
 */
export default function HabitGoalPicker({ initial, onSave, onRemove, onSaving, disabled, children, Actions = Plain }) {
  const [{ days }, change, { forget }] = useFormMemory("habit-goal", { days: initial ?? null });
  const { saving, error, submit } = useSubmit(onSaving);
  const submitAndForget = (action) => submit(async () => {
    await action();
    forget();
  });
  const busy = saving || disabled;

  return (
    <div className="flex flex-col gap-3">
      {/* Two rows where seven would be too narrow */}
      <NumberChoice
        label="Days a week" options={OPTIONS} value={days} onChange={(n) => change({ days: n })} disabled={busy}
        optionLabel={(n) => `${n} ${n === 1 ? "day" : "days"} a week`}
        className="grid-cols-4 min-[375px]:grid-cols-7"
      />
      <Actions>
        {error && <p role="alert" className="text-sm leading-5 text-muted-foreground">Couldn't save. Please try again.</p>}
        <Button
          type="button"
          className="h-12 w-full rounded-xl text-base font-semibold"
          disabled={busy || days === null}
          onClick={() => submitAndForget(() => onSave(days))}
        >
          {days === null ? "Set goal" : `Aim for ${days} a week`}
        </Button>
        {onRemove && (
          <Button type="button" variant="ghost" className="h-11 text-muted-foreground" disabled={busy} onClick={() => submitAndForget(onRemove)}>
            Remove goal
          </Button>
        )}
      </Actions>
      {children}
    </div>
  );
}

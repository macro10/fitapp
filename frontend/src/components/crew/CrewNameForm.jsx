import { useFormMemory } from "../../hooks/useFormMemory";
import { useSubmit } from "../../hooks/useSubmit";
import { crewErrorText } from "../../utils/crew";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

const MAX_NAME_LENGTH = 30;

/** Names a new Crew or renames one. `formKey`: the form's place in useFormMemory. */
export default function CrewNameForm({ formKey, name = "", submitLabel, onSave }) {
  const [values, change, { forget }] = useFormMemory(formKey, { name });
  const { saving, error, submit } = useSubmit();
  const typed = values.name.trim();

  const save = (e) => {
    e.preventDefault();
    if (saving || !typed || typed === name) return;
    submit(async () => {
      await onSave(typed);
      forget();
    });
  };

  return (
    <form onSubmit={save}>
      <label htmlFor="crew-name" className="mb-2 block text-sm font-semibold text-muted-foreground">Crew name</label>
      <div className="flex gap-2">
        <Input
          id="crew-name"
          value={values.name}
          onChange={(e) => change({ name: e.target.value })}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
        />
        <Button type="submit" className="h-11 shrink-0" disabled={saving || !typed || typed === name}>{submitLabel}</Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm">{crewErrorText(error, "Couldn't save the name. Try again.")}</p>
      )}
    </form>
  );
}

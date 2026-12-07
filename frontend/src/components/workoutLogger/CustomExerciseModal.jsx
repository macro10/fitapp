// Custom exercise bottom sheet: name + Kind (Strength/Cardio) + muscle group. Muscle group is an
// inline chip group (not a dropdown) so it can never cover Save/Cancel, and nothing is selected
// until the user picks one. Cardio hides it (sent as legs, ignored for cardio). Kind is fixed
// once created, so editing shows no toggle; `strengthOnly` (superset partner) hides it too.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  sheetButtonClass,
} from "../ui/sheet";
import { cn } from "../../lib/utils";
import { isCardio } from "../../utils/cardio";

const GROUPS = ["chest", "back", "shoulders", "arms", "legs", "core"];
const KINDS = [["strength", "Strength"], ["cardio", "Cardio"]];
const label = (g) => g.charAt(0).toUpperCase() + g.slice(1);
const chipClass = (selected) =>
  cn(
    "h-11 rounded-xl border text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-foreground hover:bg-accent"
  );

// `editing` = an existing custom exercise: the sheet prefills it and becomes "Edit custom exercise".
export default function CustomExerciseModal({ open, onClose, onCreate, initialName, editing, strengthOnly }) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState(null);
  const [kind, setKind] = useState("strength");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // sync guard: two taps in one tick both see saving=false

  // Prefill with whatever the user searched for when opening
  useEffect(() => {
    if (open) {
      setName(((editing ? editing.name : initialName) || "").trim());
      setGroup(editing?.muscle_group || null);
      setKind(isCardio(editing) ? "cardio" : "strength");
      setSaving(false);
      savingRef.current = false;
    }
  }, [open, initialName, editing]);

  const cardio = kind === "cardio";
  const canSave = useMemo(() => name.trim().length >= 2 && (cardio || !!group), [name, group, cardio]);

  // Fields reset on open (above), not here, so the form doesn't blank during the slide-out.
  const handleClose = () => onClose?.();

  // Waits for onCreate; it returns false on failure, which keeps the form open with its input.
  // `saving` blocks double taps (each would create a duplicate).
  const handleSave = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const now = Date.now();
    const ok = await onCreate?.({
      id: `custom-${now}`,
      name: name.trim(),
      muscle_group: cardio ? "legs" : group,
      isCustom: true,
      level: "beginner",
      primaryMuscles: [],
      secondaryMuscles: [],
      instructions: [],
      category: kind,
      images: [],
    });
    savingRef.current = false;
    setSaving(false);
    if (ok !== false) handleClose();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) handleClose(); }}>
      <SheetContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="flex flex-col"
        >
          <SheetHeader>
            <SheetTitle>{editing ? "Edit custom exercise" : "Add custom exercise"}</SheetTitle>
            <SheetDescription>
              {editing
                ? cardio ? "Rename it." : "Rename it or change its muscle group."
                : "Create an exercise tailored to your routine."}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="custom-exercise-name">Exercise name</Label>
              <Input
                id="custom-exercise-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Romanian Deadlift"
                className="h-11"
              />
            </div>

            {!editing && !strengthOnly && (
              <div className="space-y-2">
                <span id="custom-exercise-kind" className="text-sm font-medium leading-none">
                  Type
                </span>
                <div role="radiogroup" aria-labelledby="custom-exercise-kind" className="grid grid-cols-2 gap-2">
                  {KINDS.map(([value, text]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={kind === value}
                      onClick={() => setKind(value)}
                      className={chipClass(kind === value)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!cardio && (
              <div className="space-y-2">
                <span id="custom-exercise-group" className="text-sm font-medium leading-none">
                  Muscle group
                </span>
                <div role="radiogroup" aria-labelledby="custom-exercise-group" className="grid grid-cols-3 gap-2">
                  {GROUPS.map((g) => {
                    const selected = group === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setGroup(g)}
                        className={chipClass(selected)}
                      >
                        {label(g)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <SheetFooter>
            <Button type="submit" className={sheetButtonClass} disabled={!canSave || saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="outline" className={sheetButtonClass} onClick={handleClose}>
              Cancel
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

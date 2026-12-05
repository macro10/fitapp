// Custom exercise bottom sheet: name + muscle group. Muscle group is an inline chip
// group (not a dropdown) so it can never cover Save/Cancel, and nothing is selected
// until the user picks one.
import { useEffect, useMemo, useState } from "react";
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

const GROUPS = ["chest", "back", "shoulders", "arms", "legs", "core"];
const label = (g) => g.charAt(0).toUpperCase() + g.slice(1);

export default function CustomExerciseModal({ open, onClose, onCreate, initialName }) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState(null);

  // Prefill with whatever the user searched for when opening
  useEffect(() => {
    if (open) {
      setName((initialName || "").trim());
      setGroup(null);
    }
  }, [open, initialName]);

  const canSave = useMemo(() => name.trim().length >= 2 && !!group, [name, group]);

  // Fields reset on open (above), not here, so the form doesn't blank during the slide-out.
  const handleClose = () => onClose?.();

  const handleSave = () => {
    if (!canSave) return;
    const now = Date.now();
    onCreate?.({
      id: `custom-${now}`,
      name: name.trim(),
      muscle_group: group,
      isCustom: true,
      level: "beginner",
      primaryMuscles: [],
      secondaryMuscles: [],
      instructions: [],
      category: "strength",
      images: [],
    });
    handleClose();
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
            <SheetTitle>Add custom exercise</SheetTitle>
            <SheetDescription>Create an exercise tailored to your routine.</SheetDescription>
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
                      className={cn(
                        "h-11 rounded-xl border text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-accent"
                      )}
                    >
                      {label(g)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <SheetFooter>
            <Button type="submit" className={sheetButtonClass} disabled={!canSave}>
              Save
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

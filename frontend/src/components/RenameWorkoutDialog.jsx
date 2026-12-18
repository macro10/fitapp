import { useEffect, useRef, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, sheetButtonClass } from "./ui/sheet";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { useFormMemory } from "../hooks/useFormMemory";
import { useToast } from "../hooks/use-toast";

export const WORKOUT_NAME_MAX = 100; // Workout.name max_length

/** "Rename" sheet of a saved workout. `onRename(name)` saves it; if that fails the sheet stays open with the text. */
export default function RenameWorkoutDialog({ open, onOpenChange, workout, onRename }) {
  const { toast } = useToast();
  const current = workout.name || "";
  const [{ name }, change, { restart, forget }] = useFormMemory(`rename:${workout.id}`, { name: current });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false); // blocks a double submit before `saving` re-renders
  const inputRef = useRef(null);
  const isOpen = useRef(open);

  useEffect(() => {
    isOpen.current = open;
    return () => { isOpen.current = false; };
  }, [open]);

  useEffect(() => {
    if (open) {
      restart();
      setFailed(false);
    }
  }, [open, workout.id, current]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save was disabled meanwhile, which loses the focus
  useEffect(() => { if (failed) inputRef.current?.focus(); }, [failed]);

  const trimmed = name.trim();
  const tooLong = trimmed.length > WORKOUT_NAME_MAX;
  const canSave = !saving && trimmed.length > 0 && !tooLong && trimmed !== current.trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await onRename(trimmed);
      forget();
      toast({ title: "Workout renamed", variant: "success", duration: 2000 });
      if (isOpen.current) onOpenChange(false);
    } catch (err) {
      console.error("Error renaming workout:", err);
      if (isOpen.current) setFailed(true);
      else toast({ title: "Couldn’t rename the workout", description: "Please try again.", duration: 3000 });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-col">
          <SheetHeader>
            <SheetTitle>Rename workout</SheetTitle>
            <SheetDescription className="sr-only">Change the name of this workout.</SheetDescription>
          </SheetHeader>
          <div className="space-y-2">
            <Label htmlFor="workout-name">Workout name</Label>
            <Input
              ref={inputRef}
              id="workout-name"
              value={name}
              onChange={(e) => change({ name: e.target.value })}
              autoFocus
              aria-invalid={tooLong || undefined}
              aria-describedby="workout-name-hint"
            />
            <p id="workout-name-hint" className="text-xs tabular-nums text-muted-foreground">
              {tooLong
                ? `Name is too long (${trimmed.length}/${WORKOUT_NAME_MAX}).`
                : `${trimmed.length}/${WORKOUT_NAME_MAX}`}
            </p>
          </div>
          {failed && <p role="alert" className="mt-3 text-sm">Couldn’t rename the workout. Please try again.</p>}
          <SheetFooter>
            <Button type="submit" className={sheetButtonClass} disabled={!canSave}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={sheetButtonClass}
              onClick={() => {
                forget(); // Cancel drops what was typed; any other way of closing keeps it
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

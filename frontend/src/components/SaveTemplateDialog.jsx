import { useEffect, useRef, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetPinnedFooter,
  SheetHeader,
  SheetTitle,
  sheetButtonClass,
} from "./ui/sheet";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { useFormMemory } from "../hooks/useFormMemory";
import { useToast } from "../hooks/use-toast";
import { createTemplate } from "../api";
import { templateExercisesFromWorkout } from "../utils/workoutTemplate";

export const TEMPLATE_NAME_MAX = 100; // WorkoutTemplate.name max_length

// Names of the exercises the template will hold, in template order.
function exerciseNames(workout) {
  const byId = new Map();
  (workout?.performed_exercises || []).forEach((pe) => {
    if (pe.exercise && typeof pe.exercise === "object") byId.set(pe.exercise.id, pe.exercise.name);
  });
  return byId;
}

// "Save as template" sheet for a saved workout: editable name (prefilled with the
// workout's name, max TEMPLATE_NAME_MAX chars, validated inline); lists the exercises it
// will include, stored in order with target_sets = sets logged (cardio: no target).
export default function SaveTemplateDialog({ open, onOpenChange, workout }) {
  const { toast } = useToast();
  const [{ name }, change, { restart, forget }] = useFormMemory(`template:${workout?.id}`, { name: workout?.name || "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const inFlight = useRef(false); // blocks a double submit before `saving` re-renders

  useEffect(() => {
    if (open) {
      restart();
      setError(null);
    }
  }, [open, workout?.id, workout?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const exercises = templateExercisesFromWorkout(workout);
  const names = exerciseNames(workout);
  const trimmed = name.trim();
  const tooLong = trimmed.length > TEMPLATE_NAME_MAX;
  const canSave = !saving && trimmed.length > 0 && !tooLong && exercises.length > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await createTemplate({ name: trimmed, exercises });
      forget();
      toast({
        title: "Template saved",
        description: `“${trimmed}” was saved as a template.`,
        variant: "success",
        duration: 2000,
      });
      onOpenChange(false);
    } catch (err) {
      console.error("Error saving template:", err);
      setError("Couldn’t save the template. Please try again.");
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
            <SheetTitle>Save as template</SheetTitle>
            <SheetDescription>
              {exercises.length} {exercises.length === 1 ? "exercise" : "exercises"}, in the order you logged them.
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-2">
            <Label htmlFor="template-name" className="block px-1 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Template name</Label>
            <Input
              id="template-name"
              value={name}
              onChange={(e) => change({ name: e.target.value })}
              autoFocus
              aria-invalid={tooLong || undefined}
              aria-describedby="template-name-hint"
              className={tooLong ? "border-destructive focus-visible:ring-destructive" : undefined}
            />
            <p
              id="template-name-hint"
              className={`text-xs tabular-nums ${tooLong ? "text-destructive" : "text-muted-foreground"}`}
            >
              {tooLong
                ? `Name is too long (${trimmed.length}/${TEMPLATE_NAME_MAX}).`
                : `${trimmed.length}/${TEMPLATE_NAME_MAX}`}
            </p>
          </div>
          {exercises.length > 0 && (
            <>
              <p aria-hidden="true" className="mt-4 px-1 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Exercises</p>
              <ol
                aria-label="Exercises in this template"
                className="min-h-0 overflow-y-auto rounded-xl border bg-card divide-y max-h-[30dvh]"
              >
                {exercises.map((ex, i) => (
                  <li key={`${ex.exercise_id}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <span className="truncate">{names.get(ex.exercise_id) || "Exercise"}</span>
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {ex.target_sets == null
                        ? "Cardio"
                        : `${ex.target_sets} ${ex.target_sets === 1 ? "set" : "sets"}`}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
          <SheetPinnedFooter>
            <Button type="submit" className={sheetButtonClass} disabled={!canSave}>
              {saving ? "Saving…" : "Save template"}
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
          </SheetPinnedFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

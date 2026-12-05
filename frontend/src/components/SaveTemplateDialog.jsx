import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { useToast } from "../hooks/use-toast";
import { createTemplate } from "../api";
import { templateExercisesFromWorkout } from "../utils/workoutTemplate";

// "Save as template" dialog for a saved workout: editable name (prefilled
// with the workout's name); stores its exercises in order with target_sets = sets logged.
export default function SaveTemplateDialog({ open, onOpenChange, workout }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const inFlight = useRef(false); // blocks a double submit before `saving` re-renders

  useEffect(() => {
    if (open) {
      setName(workout?.name || "");
      setError(null);
    }
  }, [open, workout?.name]);

  const exercises = templateExercisesFromWorkout(workout);
  const trimmed = name.trim();
  const canSave = !saving && trimmed.length > 0 && exercises.length > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await createTemplate({ name: trimmed, exercises });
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Save as template</DialogTitle>
            <DialogDescription>
              {exercises.length} {exercises.length === 1 ? "exercise" : "exercises"}, in the order you logged them.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="template-name">Template name</Label>
            <Input
              id="template-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              autoFocus
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1 h-12 rounded-xl"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1 h-12 rounded-xl" disabled={!canSave}>
              {saving ? "Saving…" : "Save template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

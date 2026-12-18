import { X } from "lucide-react";
import { ConfirmSheet } from "../ui/sheet";

// "Discard workout" confirm: Discard (red) above, Keep logging bottom-most. `editing`: the changes to a saved workout.
export const CancelWorkoutDialog = ({ open, onOpenChange, onConfirm, editing = false }) => (
  <ConfirmSheet
    open={open}
    onOpenChange={onOpenChange}
    icon={X}
    title={editing ? "Discard changes?" : "Discard workout?"}
    description={editing
      ? "The workout stays as it was saved. This can’t be undone."
      : "Everything logged in this workout will be lost. This can’t be undone."}
    confirmLabel={editing ? "Discard changes" : "Discard workout"}
    cancelLabel={editing ? "Keep editing" : "Keep logging"}
    onConfirm={onConfirm}
  />
);

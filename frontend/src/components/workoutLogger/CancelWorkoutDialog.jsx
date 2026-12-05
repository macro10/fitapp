import { X } from "lucide-react";
import { ConfirmSheet } from "../ui/sheet";

// "Discard workout" confirm: Discard (red) above, Keep logging bottom-most.
export const CancelWorkoutDialog = ({ open, onOpenChange, onConfirm }) => (
  <ConfirmSheet
    open={open}
    onOpenChange={onOpenChange}
    icon={X}
    title="Discard workout?"
    description="Everything logged in this workout will be lost. This can’t be undone."
    confirmLabel="Discard workout"
    cancelLabel="Keep logging"
    onConfirm={onConfirm}
  />
);

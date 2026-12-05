import { toast } from "../../hooks/use-toast";
import { ToastAction } from "./toast";

export const UNDO_TOAST_DURATION = 5000;

/** Toast with an "Undo" action button; `onUndo` runs if tapped before it closes. */
export function undoToast({ title, description, onUndo, duration = UNDO_TOAST_DURATION }) {
  const t = toast({
    title,
    description,
    duration,
    action: (
      <ToastAction
        altText="Undo"
        onClick={() => {
          onUndo?.();
          t.dismiss();
        }}
      >
        Undo
      </ToastAction>
    ),
  });
  return t;
}

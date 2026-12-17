import { useRef, useState } from "react";
import { crewErrorText } from "../utils/crew";
import { useToast } from "./use-toast";

/**
 * `{ busy, run(request, failed) }` for the buttons of a Crew Challenge; `change`, `reload` as useCrew gives them.
 * One at a time: further taps do nothing. `onDone()` once what was pressed may be gone, to give the focus a place.
 * Show `busy` with aria-disabled, not disabled: the button keeps the focus if it fails.
 */
export function useChallengeChange({ change, reload, onDone }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = async (request, failed) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await change(request);
      onDone();
    } catch (err) {
      const status = err?.response?.status;
      toast({ title: status === 404 ? "This challenge is no longer there" : crewErrorText(err, failed) });
      if (status === 404 || status === 400) { // what is shown is out of date
        await reload();
        onDone();
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return { busy, run };
}

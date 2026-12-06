import { useEffect, useState } from "react";
import { latestResumableDraft, DRAFTS_CHANGED_EVENT } from "../utils/workoutDrafts";

const sameDraft = (a, b) =>
  a === b || (!!a && !!b && a.id === b.id && a.updatedAt === b.updatedAt);

/**
 * The draft to offer for resuming (most recently updated non-empty one), or null.
 * Re-reads on draft writes (this tab or others) and when the window regains focus.
 */
export function useResumableDraft() {
  const [draft, setDraft] = useState(() => latestResumableDraft());
  useEffect(() => {
    const refresh = () => {
      const next = latestResumableDraft();
      setDraft((prev) => (sameDraft(prev, next) ? prev : next));
    };
    refresh();
    const events = [DRAFTS_CHANGED_EVENT, "storage", "focus"];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => events.forEach((e) => window.removeEventListener(e, refresh));
  }, []);
  return draft;
}

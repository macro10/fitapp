import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PlayIcon } from "lucide-react";
import { draftDisplayName } from "../utils/workoutDrafts";
import { formatElapsed } from "../utils/workoutSummary";
import { formatElapsed as formatAge } from "../utils/workoutWeeks";

const DAY_MS = 24 * 60 * 60 * 1000;

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Slim "<name> · <elapsed> · Resume" bar for an in-progress draft; tap → back into the logger. */
export function ResumeBar({ draft }) {
  const navigate = useNavigate();
  const now = useNow();
  const name = draftDisplayName(draft);
  const start = new Date(draft.startedAt || draft.createdAt);
  // Live m:ss / h:mm:ss clock; a draft left for a day or more just shows its age ("2d").
  const elapsed = now - start >= DAY_MS ? formatAge(start, now) : formatElapsed(now - start.getTime());

  return (
    <button
      type="button"
      data-testid="resume-bar"
      aria-label={`Resume ${name}`}
      onClick={() => navigate(`/log/${encodeURIComponent(draft.id)}`)}
      className="flex h-11 w-full items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 text-left text-sm"
    >
      <PlayIcon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 truncate font-medium">{name}</span>
      <span className="shrink-0 text-muted-foreground" aria-hidden>·</span>
      <span className="flex-1 shrink-0 text-muted-foreground num">{elapsed}</span>
      <span className="shrink-0 text-muted-foreground" aria-hidden>·</span>
      <span className="shrink-0 font-semibold text-primary">Resume</span>
    </button>
  );
}

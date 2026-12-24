// frontend/src/components/workoutLogger/ExerciseHistoryDialog.jsx
import { useMemo } from "react";
import { LoadError } from "../ui/load-error";
import { History } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../ui/sheet";
import { HISTORY_ROW_LIMIT } from "../../utils/exerciseHistory";
import { isCardio, isCardioEntry } from "../../utils/cardio";
import { cardioMetrics, cardioRows, strengthMetrics, strengthRows } from "../../utils/sessionHistory";
import { SessionHistory } from "../ui/session-history";
import { useWeightUnit } from "../../contexts/PreferencesContext";

/**
 * The user's past sessions of one exercise (newest first, last 20) as a SessionHistory: chart (Top set /
 * Volume, cardio Distance) over rows. Cardio (a cardio exercise, or every row cardio) reads "30:00 · 5 km · 6:00/km";
 * a cardio-shaped row of a strength exercise keeps that line too. Strength rows are the exercise page's one-line
 * session rows ("Dec 19  3 × 8 @ 195  247", Est. 1RM named once in the header, one trophy on the best row shown).
 * `prs` (records endpoint) put the PR mark on a cardio exercise's sessions; none (not loaded / failed) = no marks.
 */
export const ExerciseHistoryDialog = ({ open, onOpenChange, exerciseName, exercise = null, sessions = [], prs = null, loading = false, error = false, onRetry }) => {
  const unit = useWeightUnit();
  const { rows, metrics, strength } = useMemo(() => {
    const list = (Array.isArray(sessions) ? sessions : []).slice(0, HISTORY_ROW_LIMIT);
    const marks = Array.isArray(prs) ? prs : [];
    if (isCardio(exercise) || (list.length > 0 && list.every(isCardioEntry))) return { rows: cardioRows(list, marks), metrics: cardioMetrics(list), strength: false };
    // one-line rows don't mark each PR: a cardio-shaped row of a strength exercise loses its mark too
    const rows = list.map((s) => (isCardioEntry(s) ? { ...cardioRows([s])[0], prKinds: [] } : strengthRows([s], unit, exercise)[0]));
    return { rows, metrics: strengthMetrics(unit), strength: true };
  }, [sessions, prs, unit, exercise]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[85dvh]">
        <SheetHeader>
          <SheetTitle className="[overflow-wrap:anywhere]">{exerciseName ? `${exerciseName} history` : "Exercise history"}</SheetTitle>
          <SheetDescription>
            Past sessions, newest first (up to {HISTORY_ROW_LIMIT}).
          </SheetDescription>
        </SheetHeader>
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground" data-testid="history-loading">
            Loading history…
          </p>
        ) : error ? (
          <div data-testid="history-error">
            <LoadError title="Couldn't load history" onRetry={onRetry} className="py-8" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center" data-testid="history-empty">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <History className="h-5 w-5" />
            </div>
            <p className="font-medium">No history yet</p>
            <p className="max-w-[30ch] text-sm text-muted-foreground">
              This is your first time logging {exerciseName || "this exercise"}. Your sessions will show up here next time.
            </p>
          </div>
        ) : (
          <div className="min-h-0 overflow-auto -mx-5 px-5">
            <SessionHistory
              key={exercise?.id ?? exerciseName}
              rows={rows}
              metrics={metrics}
              label={exerciseName ? `${exerciseName} sessions` : "Sessions"}
              oneLine={strength}
              markBest={strength}
              valueHeader={strength && rows.some((row) => row.valueLabel) ? `Est. 1RM (${unit})` : undefined}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

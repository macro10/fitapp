// frontend/src/components/workoutLogger/ExerciseHistoryDialog.jsx
import { useMemo } from "react";
import { History } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../ui/sheet";
import { formatHistoryRows, HISTORY_ROW_LIMIT } from "../../utils/exerciseHistory";
import { useWeightUnit } from "../../contexts/PreferencesContext";

/**
 * Table of the user's past sessions of one exercise (newest first, last 20). Cardio sessions
 * (all rows cardio) show Date · Duration · Distance · Pace instead of sets/top set/volume.
 */
export const ExerciseHistoryDialog = ({ open, onOpenChange, exerciseName, exercise = null, sessions = [], loading = false, error = false }) => {
  const unit = useWeightUnit();
  const rows = useMemo(() => formatHistoryRows(sessions, new Date(), unit, exercise), [sessions, unit, exercise]);
  const cardio = rows.length > 0 && rows.every((r) => r.cardio);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[85dvh]">
        <SheetHeader>
          <SheetTitle className="truncate">{exerciseName ? `${exerciseName} history` : "Exercise history"}</SheetTitle>
          <SheetDescription>
            Past sessions, newest first (up to {HISTORY_ROW_LIMIT}).
          </SheetDescription>
        </SheetHeader>
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground" data-testid="history-loading">
            Loading history…
          </p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive" data-testid="history-error">
            Couldn't load history. Try again later.
          </p>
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
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                {cardio ? (
                  <tr className="border-b">
                    <th className="py-2 pr-2 text-left font-medium">Date</th>
                    <th className="py-2 pr-2 text-right font-medium">Duration</th>
                    <th className="py-2 pr-2 text-right font-medium">Distance</th>
                    <th className="py-2 text-right font-medium">Pace</th>
                  </tr>
                ) : (
                  <tr className="border-b">
                    <th className="py-2 pr-2 text-left font-medium">Date</th>
                    <th className="py-2 pr-2 text-left font-medium">Sets</th>
                    <th className="py-2 pr-2 text-right font-medium">Top set</th>
                    <th className="py-2 text-right font-medium">Volume</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {cardio && rows.map((row, i) => (
                  <tr key={row.id ?? i} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-2 whitespace-nowrap">{row.date}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{row.duration}</td>
                    <td className="py-2 pr-2 text-right tabular-nums whitespace-nowrap">{row.distance}</td>
                    <td className="py-2 text-right tabular-nums whitespace-nowrap">{row.pace}</td>
                  </tr>
                ))}
                {!cardio && rows.map((row, i) => (
                  <tr key={row.id ?? i} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-2 whitespace-nowrap">{row.date}</td>
                    <td className="py-2 pr-2">{row.sets}</td>
                    <td className="py-2 pr-2 text-right tabular-nums">{row.topSet}</td>
                    <td className="py-2 text-right tabular-nums">{row.volume}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};

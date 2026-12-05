// frontend/src/components/workoutLogger/ExerciseHistoryDialog.jsx
import { useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { formatHistoryRows, HISTORY_ROW_LIMIT } from "../../utils/exerciseHistory";

/** Table of the user's past sessions of one exercise (newest first, last 20). */
export const ExerciseHistoryDialog = ({ open, onOpenChange, exerciseName, sessions = [], loading = false, error = false }) => {
  const rows = useMemo(() => formatHistoryRows(sessions), [sessions]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] w-[calc(100%-2rem)] overflow-hidden rounded-xl p-4 flex flex-col">
        <DialogHeader className="text-left">
          <DialogTitle>{exerciseName ? `${exerciseName} history` : "Exercise history"}</DialogTitle>
          <DialogDescription>
            Past sessions, newest first (up to {HISTORY_ROW_LIMIT}).
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground" data-testid="history-loading">
            Loading history…
          </p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive" data-testid="history-error">
            Couldn't load history. Try again later.
          </p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground" data-testid="history-empty">
            You haven't done this exercise yet.
          </p>
        ) : (
          <div className="overflow-auto -mx-4 px-4">
            <table className="w-full text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2 text-left font-medium">Date</th>
                  <th className="py-2 pr-2 text-left font-medium">Sets</th>
                  <th className="py-2 pr-2 text-right font-medium">Top set</th>
                  <th className="py-2 text-right font-medium">Volume</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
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
      </DialogContent>
    </Dialog>
  );
};

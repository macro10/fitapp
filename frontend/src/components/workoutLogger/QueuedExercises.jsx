// Exercises queued from a template, not yet logged. Tap to log, X to skip.
import { ListChecks, X } from "lucide-react";
import { Button } from "../ui/button";

export const QueuedExercises = ({ queue, onStart, onSkip }) => {
  if (!queue?.length) return null;

  return (
    <section className="space-y-4" aria-label="Up next">
      <h2 className="text-lg font-semibold">Up Next</h2>
      <div className="space-y-2">
        {queue.map((item, index) => {
          const name = item.exercise?.name || "Unknown Exercise";
          return (
            <div
              key={item.id ?? index}
              data-testid="queued-exercise"
              className="flex items-center justify-between rounded-lg border border-dashed bg-muted/5"
            >
              <button
                type="button"
                onClick={() => onStart(item.exercise)}
                className="flex flex-1 items-center justify-between gap-2 p-4 text-left hover:bg-accent/30 rounded-l-lg transition-colors"
                aria-label={`Log ${name}`}
              >
                <span className="flex items-center gap-2">
                  <ListChecks className="h-5 w-5 text-muted-foreground" />
                  <span className="font-medium">{name}</span>
                </span>
                <span className="text-sm text-muted-foreground">
                  {item.target_sets} target {item.target_sets === 1 ? "set" : "sets"}
                </span>
              </button>
              <Button
                variant="ghostDestructive"
                size="icon"
                className="mx-2"
                aria-label={`Skip ${name}`}
                onClick={() => onSkip(index)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
};

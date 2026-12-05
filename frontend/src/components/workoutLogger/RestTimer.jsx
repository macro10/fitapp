import { useState, useEffect } from "react";
import { Timer } from "lucide-react";

// Elapsed time since `startTime` (ms). If there is no start time yet, starts one now via `onStart`.
// Without `onStart` it keeps its own start time.
export function RestTimer({ startTime, onStart }) {
  const [elapsedTime, setElapsedTime] = useState(0);
  const [localStart, setLocalStart] = useState(null);
  const start = startTime ?? localStart;

  useEffect(() => {
    if (start == null) {
      if (onStart) onStart(Date.now());
      else setLocalStart(Date.now());
      return undefined;
    }
    const tick = () => setElapsedTime(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [start, onStart]);

  // Format time as MM:SS
  const minutes = Math.floor(elapsedTime / 60);
  const seconds = elapsedTime % 60;
  const formattedTime = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  return (
    <div className="flex items-center gap-2 text-muted-foreground">
      <Timer className="h-4 w-4" />
      <span className="font-mono">{formattedTime}</span>
    </div>
  );
}

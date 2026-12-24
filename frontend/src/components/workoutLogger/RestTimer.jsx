import { useState, useEffect } from "react";
import { Timer } from "lucide-react";

const format = (secs) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
};

// Count-up time since `startTime` (ms timestamp of the last logged set).
export function RestTimer({ startTime }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startTime) / 1000)));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="rest-timer">
      <Timer className="h-4 w-4" />
      <span>
        <span className="num font-medium text-foreground">{format(elapsed)}</span> since last set
      </span>
    </div>
  );
}

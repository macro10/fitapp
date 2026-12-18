// Shared load-error block: what failed, why (offline vs server), and Retry. Neutral colors only.
import { Button } from "./button";

export function loadErrorReason(error) {
  return error?.response
    ? "Something went wrong on our side. Try again in a moment."
    : "Check your connection and try again.";
}

export function LoadError({ title, error, onRetry, className = "" }) {
  return (
    <div role="alert" className={`px-4 py-10 text-center ${className}`}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{loadErrorReason(error)}</p>
      <Button variant="outline" className="mt-4 h-11 min-w-[44px] rounded-xl" onClick={onRetry}>Retry</Button>
    </div>
  );
}

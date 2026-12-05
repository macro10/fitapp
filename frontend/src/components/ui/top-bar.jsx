import { ChevronLeft } from "lucide-react";
import { Button } from "./button";
import { cn } from "../../lib/utils";

/**
 * Full-bleed screen header: back button, title (+ optional subtitle), optional right slot
 * (e.g. a ⋯ menu). Safe-area aware at the top.
 */
export function TopBar({ title, subtitle, onBack, backLabel = "Back", right, className }) {
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex items-center gap-1 border-b bg-background/95 backdrop-blur-sm",
        "px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]",
        className
      )}
    >
      {onBack && (
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label={backLabel}
          onClick={onBack}
        >
          <ChevronLeft className="!size-6" />
        </Button>
      )}
      <div className="min-w-0 flex-1 px-1">
        <h1 className="truncate text-lg font-semibold leading-tight">{title}</h1>
        {subtitle && (
          <p className="truncate text-sm text-muted-foreground num">{subtitle}</p>
        )}
      </div>
      {right && <div className="flex shrink-0 items-center">{right}</div>}
    </header>
  );
}

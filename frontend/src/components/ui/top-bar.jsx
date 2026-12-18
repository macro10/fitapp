import { ChevronLeft } from "lucide-react";
import { Button } from "./button";
import { cn } from "../../lib/utils";

/**
 * Full-bleed screen header: back button, title (+ optional subtitle), optional right slot
 * (e.g. a ⋯ menu). Safe-area aware at the top.
 * With `onTitleChange` the title is an inline-editable input (`titleLabel` names it).
 * With `onTitleClick` the title is a button (named by the title), e.g. to open details.
 */
export function TopBar({
  title,
  subtitle,
  onBack,
  backLabel = "Back",
  right,
  className,
  onTitleChange,
  titleLabel = "Title",
  titlePlaceholder,
  onTitleClick,
}) {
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
        {onTitleChange ? (
          <input
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            aria-label={titleLabel}
            placeholder={titlePlaceholder}
            className="-mx-1 min-h-[44px] w-full truncate rounded-md bg-transparent px-1 text-lg font-semibold leading-tight hover:bg-accent/40 focus:bg-accent/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        ) : onTitleClick ? (
          <h1 className="line-clamp-2 break-words text-lg font-semibold leading-tight">
            <button
              type="button"
              onClick={onTitleClick}
              className="-mx-1 max-w-full break-words rounded-md px-1 text-left underline decoration-muted-foreground/40 underline-offset-4 hover:bg-accent/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {title}
            </button>
          </h1>
        ) : (
          <h1 className="line-clamp-2 break-words text-lg font-semibold leading-tight">{title}</h1>
        )}
        {subtitle && (
          <p className="truncate text-sm text-muted-foreground num">{subtitle}</p>
        )}
      </div>
      {right && <div className="flex shrink-0 items-center">{right}</div>}
    </header>
  );
}

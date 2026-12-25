import { ChevronLeft } from "lucide-react";
import { Button } from "./button";
import { cn } from "../../lib/utils";

/**
 * Full-bleed screen header: back button, title (+ optional subtitle), optional right slot
 * (e.g. a ⋯ menu). Safe-area aware at the top.
 * With `onTitleChange` the title is an inline-editable input (`titleLabel` names it).
 * With `onTitleClick` the title is a button (named by the title), e.g. to open details;
 * `titleName` names it when the shown title is a shortened one (the full lift name).
 */
export function TopBar({
  title,
  titleAs: Title = "h1", // "p" on a page whose h1 is its verdict
  subtitle,
  onBack,
  backLabel = "Back",
  right,
  className,
  onTitleChange,
  titleLabel = "Title",
  titlePlaceholder,
  onTitleClick,
  titleName,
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
          // 18 px at most on a narrow screen, so large text wraps between words, never inside one;
          // there the name is shown whole, however many lines it takes
          <Title className="text-[min(1.125rem,5.625vw)] font-semibold leading-tight">
            {/* the button reaches 44 px high around the one text line; hover and focus show on the text only */}
            <button
              type="button"
              onClick={onTitleClick}
              aria-label={titleName && titleName !== title ? titleName : undefined}
              className="group relative -mb-3.5 -mt-2 block max-w-full pb-3.5 pt-2 text-left focus:outline-none"
            >
              <span className="-mx-1 line-clamp-2 rounded-md max-[359px]:line-clamp-none px-1 underline decoration-muted-foreground/40 underline-offset-4 group-hover:bg-accent/40 group-focus-visible:ring-2 group-focus-visible:ring-ring">
                {title}
              </span>
            </button>
          </Title>
        ) : (
          <Title className="line-clamp-2 break-words text-lg font-semibold leading-tight">{title}</Title>
        )}
        {subtitle && (
          <p className="truncate text-sm text-muted-foreground num">{subtitle}</p>
        )}
      </div>
      {right && <div className="flex shrink-0 items-center">{right}</div>}
    </header>
  );
}

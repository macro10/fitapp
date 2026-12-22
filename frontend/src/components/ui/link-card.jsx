import * as React from "react"
import { Link } from "react-router-dom"
import { ChevronRight } from "lucide-react"

import { cn } from "../../lib/utils"

// Shared press feedback of every tappable surface (ui-conventions rule 12).
// Only pressing or hovering the link lights the surface, not an inner action.
export const pressClass =
  "transition-colors [&:has(.surface-link:active)]:bg-muted/60 [@media(hover:hover)]:[&:has(.surface-link:hover)]:bg-muted/40"

// The whole surface is one link (`to`) or one button (`onOpen`, e.g. a sheet),
// named by its title; `actions` sit above it.
function Surface({ to, onOpen, title, children, actions, chevron = true, className, linkClassName, afterRound, ...linkProps }) {
  const opener = cn(
    "surface-link block truncate font-semibold text-foreground focus-visible:outline-none",
    "after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring",
    afterRound,
    linkClassName,
  )
  return (
    <div className={cn("relative flex items-center gap-3", pressClass, className)}>
      <div className="min-w-0 flex-1">
        {onOpen ? (
          <button type="button" onClick={onOpen} className={cn(opener, "w-full text-left")} {...linkProps}>
            {title}
          </button>
        ) : (
          <Link to={to} className={opener} {...linkProps}>
            {title}
          </Link>
        )}
        {children}
      </div>
      {actions && (
        <div className="relative z-10 flex shrink-0 items-center gap-2 [&>*]:min-h-[44px] [&>*]:min-w-[44px]">
          {actions}
        </div>
      )}
      {chevron && <ChevronRight data-chevron aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />}
    </div>
  )
}

export function LinkCard({ className, ...props }) {
  return (
    <Surface
      className={cn("rounded-2xl border bg-card px-5 py-4 text-card-foreground shadow-card", className)}
      afterRound="after:rounded-2xl"
      {...props}
    />
  )
}

export function LinkRow({ className, ...props }) {
  return <Surface className={cn("min-h-[44px] px-4 py-3", className)} {...props} />
}

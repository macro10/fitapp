import * as React from "react"
import { Link } from "react-router-dom"
import { ChevronRight } from "lucide-react"

import { cn } from "../../lib/utils"

// Shared press feedback of every tappable surface (ui-conventions rule 12).
// Only pressing or hovering the link lights the surface, not an inner action.
export const pressClass =
  "transition-colors [&:has(.surface-link:active)]:bg-muted/60 [@media(hover:hover)]:[&:has(.surface-link:hover)]:bg-muted/40"

// The same feedback for a link that is itself the whole surface (no stretched link inside it), e.g. a Feed comment line.
export const pressSelfClass = "transition-colors active:bg-muted/60 [@media(hover:hover)]:hover:bg-muted/40"

const stretched = "surface-link focus-visible:outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"

// The stretched link alone, for a surface whose layout Surface can't hold (Feed Item: the title sits mid-card and the
// link is named by several parts). Its parent needs `relative` and `pressClass`.
export function SurfaceLink({ className, ...props }) {
  return <Link data-tap="link" className={cn(stretched, className)} {...props} />
}

// The least width the text keeps beside a `trailing` picture: with less (narrow screen, large text) the picture
// moves under the text, which then has the whole width. In rem, so it follows the text size.
const TEXT_BESIDE = "min-w-[min(6.5rem,100%)]"

// The whole surface is one link (`to`) or one button (`onOpen`, e.g. a sheet),
// named by its title; `actions` sit above it. `titleAs` ("h2", "h3") wraps the
// link in that heading, so the page keeps its heading levels.
// `mark` = the data attribute the UI atlas finds the surface by for its text budget (`data-card`, `data-card-row`).
// `leading` (e.g. a Progress Ring) sits before the title. `below` is content under the title row that takes the
// surface's whole width (not narrowed by `actions` and the chevron). `trailing` is drawn before the chevron, under
// the link (a tap on it opens the row): pictures only, nothing to press.
function Surface({ mark, to, onOpen, title, titleAs: Title, children, below, actions, trailing, leading, chevron = true, className, linkClassName, afterRound, ...linkProps }) {
  const opener = cn(
    stretched,
    "block break-words font-semibold text-foreground",
    afterRound,
    linkClassName,
  )
  const text = (
    <div className={cn("min-w-0 flex-1", trailing && TEXT_BESIDE)}>
      {wrap(Title, onOpen ? (
        <button type="button" data-tap="open" onClick={onOpen} className={cn(opener, "w-full text-left")} {...linkProps}>
          {title}
        </button>
      ) : (
        <Link to={to} data-tap="link" className={opener} {...linkProps}>
          {title}
        </Link>
      ))}
      {children}
    </div>
  )
  const row = (
    <>
      {leading}
      {trailing ? (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          {text}
          {trailing}
        </div>
      ) : text}
      {actions && (
        <div className="relative z-10 flex shrink-0 items-center gap-2 [&>*]:min-h-[44px] [&>*]:min-w-[44px]">
          {actions}
        </div>
      )}
      {chevron && <ChevronRight data-chevron aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />}
    </>
  )
  if (!below) return <div {...mark} className={cn("relative flex items-center gap-3", pressClass, className)}>{row}</div>
  return (
    <div {...mark} className={cn("relative", pressClass, className)}>
      <div className="flex items-center gap-3">{row}</div>
      {below}
    </div>
  )
}

const wrap = (Title, opener) => (Title ? <Title className="min-w-0 tracking-normal">{opener}</Title> : opener)

export function LinkCard({ className, ...props }) {
  return (
    <Surface
      mark={{ "data-card": "" }}
      className={cn("rounded-2xl border bg-card px-5 py-4 text-card-foreground shadow-card", className)}
      afterRound="after:rounded-2xl"
      {...props}
    />
  )
}

export function LinkRow({ className, ...props }) {
  return <Surface mark={{ "data-card-row": "" }} className={cn("min-h-[44px] px-4 py-3", className)} {...props} />
}

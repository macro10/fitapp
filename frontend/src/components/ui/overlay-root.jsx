// Sheets, dialogs, menus and pickers are not back steps (docs/adr/0009-screens-are-back-steps-overlays-are-not.md):
// they add no history entry. Leaving the screen closes them at once, without their closing animation.
import { useCallback, useContext, useLayoutEffect, useRef, useState } from "react"
import { UNSAFE_LocationContext as LocationContext } from "react-router-dom"
import { traceNav } from "../../utils/navTrace"

/**
 * A Radix root (Dialog, AlertDialog, Popover, Select) that closes when its screen is left. Outside a Router it is the plain root.
 * `name` is what the nav trace calls it. `withinPath`: stays through history steps on the same path, for an overlay that its
 * page opens and closes by such a step itself (a story and its comments).
 */
export function withOverlay(Root, name) {
  return function OverlayRoot({ open: controlled, defaultOpen = false, onOpenChange, withinPath = false, ...props }) {
    const [own, setOwn] = useState(defaultOpen)
    const open = controlled ?? own
    const page = useContext(LocationContext)
    const key = page?.location.key
    const pathname = page?.location.pathname
    const last = useRef({ key, pathname, open })
    // A page that only replaces its own state (same path) is still the same screen
    const sameScreen = last.current.key === key
      || ((withinPath || page?.navigationType === "REPLACE") && last.current.pathname === pathname)
    const carried = open && last.current.open && !sameScreen // still open from the screen that was left
    const change = useCallback((next) => {
      setOwn(next)
      onOpenChange?.(next)
    }, [onOpenChange])
    useLayoutEffect(() => {
      const shown = open && !carried
      if (last.current.open !== shown) traceNav(shown ? "overlay-open" : "overlay-close", { path: pathname, what: name })
      last.current = { key, pathname, open: shown }
      if (carried) change(false)
    })
    // A new root on another screen: the old one's content goes at once, with no closing animation
    return <Root key={sameScreen ? undefined : key} {...props} open={open && !carried} onOpenChange={change} />
  }
}

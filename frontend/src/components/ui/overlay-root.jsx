// Sheets, dialogs, menus and pickers are not back steps (docs/adr/0009-screens-are-back-steps-overlays-are-not.md):
// they add no history entry. Leaving the screen closes them at once, without their closing animation.
import { useCallback, useContext, useLayoutEffect, useRef, useState } from "react"
import { UNSAFE_LocationContext as LocationContext } from "react-router-dom"

/** A Radix root (Dialog, AlertDialog, Popover, Select) that closes when its screen is left. Outside a Router it is the plain root. */
export function withOverlay(Root) {
  return function OverlayRoot({ open: controlled, defaultOpen = false, onOpenChange, ...props }) {
    const [own, setOwn] = useState(defaultOpen)
    const open = controlled ?? own
    const page = useContext(LocationContext)
    const key = page?.location.key
    const pathname = page?.location.pathname
    const last = useRef({ key, pathname, open })
    // A page that only replaces its own state (same path) is still the same screen
    const sameScreen = last.current.key === key || (page?.navigationType === "REPLACE" && last.current.pathname === pathname)
    const carried = open && last.current.open && !sameScreen // still open from the screen that was left
    const change = useCallback((next) => {
      setOwn(next)
      onOpenChange?.(next)
    }, [onOpenChange])
    useLayoutEffect(() => {
      last.current = { key, pathname, open: open && !carried }
      if (carried) change(false)
    })
    // A new root on another screen: the old one's content goes at once, with no closing animation
    return <Root key={sameScreen ? undefined : key} {...props} open={open && !carried} onOpenChange={change} />
  }
}

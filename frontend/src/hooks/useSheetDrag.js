import { useEffect } from "react"

const DECIDE_PX = 4 // movement that tells a drag from a scroll; iOS starts scrolling at about 10
const FLICK_PX = 20 // a flick is at least this long...
const FLICK_SPEED = 0.4 // ...and this fast (px per ms)
const SPEED_WINDOW_MS = 100 // speed is measured over the last moments before letting go
const SPRING_BACK = "200ms ease-out"

// Controls that use a vertical move themselves
const OWN_DRAG = 'input[type="range"], [role="slider"], [data-rwp-wrapper], [contenteditable="true"]'

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

function contentIsAtTop(target, sheet) {
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return false
    if (el === sheet) break
  }
  return true
}

function isSelectingText(target, sheet) {
  if (target === document.activeElement && target.matches("input, textarea")) return true
  const selection = document.getSelection()
  return !!selection && !selection.isCollapsed && sheet.contains(selection.anchorNode)
}

/**
 * Drag a bottom sheet down to close it: by touch from anywhere while its content is scrolled
 * to the top, by mouse from the handle. The sheet is the handle's parent element.
 * Closing clicks `closeRef` (the Radix close/cancel button), so it takes the same path as a tap;
 * the sheet stays where it was let go and the closing animation starts there.
 *
 * Positions are written straight to the elements: a render per move would lag the finger.
 * Touch listeners are native because React's are passive and can't stop the browser's scroll.
 */
export function useSheetDrag({ handleRef, overlayRef, closeRef }) {
  useEffect(() => {
    const handle = handleRef.current
    const sheet = handle.parentElement
    const overlay = overlayRef.current
    let touchStart = null // { x, y, target } until the first move decides: drag or not ours
    let touched = null // the element under the finger: it gets the touch's events even once React removed it
    let drag = null // { startY, from, offset, height, samples } while the sheet follows the finger

    const place = (offset, height) => {
      sheet.style.transform = offset == null ? "" : `translateY(${offset}px)`
      if (overlay) overlay.style.opacity = offset == null ? "" : String(1 - offset / height)
    }
    const setTransition = (timing) => {
      sheet.style.transition = timing ? `transform ${timing}` : "none"
      if (overlay) overlay.style.transition = timing ? `opacity ${timing}` : "none"
    }

    const startDrag = (y, time) => {
      // Caught while still sliding in or springing back: go on from where it is now
      const shownTop = sheet.getBoundingClientRect().top
      setTransition(null)
      place(null)
      ;[sheet, overlay].forEach((el) => el?.getAnimations?.().forEach((animation) => animation.finish()))
      const offset = Math.max(0, shownTop - sheet.getBoundingClientRect().top)
      drag = { startY: y - offset, from: offset, offset, height: sheet.offsetHeight, samples: [{ y, time }] }
      place(offset, drag.height)
    }
    const moveDrag = (y, time) => {
      drag.offset = Math.max(0, y - drag.startY)
      drag.samples = [...drag.samples.filter((s) => time - s.time <= SPEED_WINDOW_MS), { y, time }]
      place(drag.offset, drag.height)
    }
    const springBack = () => {
      touchStart = null
      drag = null
      setTransition(prefersReducedMotion() ? null : SPRING_BACK)
      place(null)
    }
    const endDrag = (time) => {
      const { from, offset, height, samples } = drag
      const [first, last] = [samples[0], samples[samples.length - 1]]
      const paused = time - last.time > SPEED_WINDOW_MS // held still before letting go: not a flick
      const speed = paused ? 0 : (last.y - first.y) / Math.max(1, last.time - first.time)
      const flicked = speed > FLICK_SPEED && offset > FLICK_PX
      const draggedFar = offset - from > height / 3 && speed > -FLICK_SPEED
      if (!flicked && !draggedFar) return springBack()
      drag = null
      closeRef.current?.click()
      // Still open a frame later: it refused to close (it is saving, for example)
      requestAnimationFrame(() => {
        if (sheet.dataset.state === "open" && !drag) springBack()
      })
    }

    const followTouch = (target) => {
      touchListeners.forEach(([name, fn]) => touched?.removeEventListener(name, fn))
      touched = target
      touchListeners.forEach(([name, fn, options]) => touched?.addEventListener(name, fn, options))
    }
    const onTouchStart = (e) => {
      if (drag) return springBack() // a second finger
      const { target } = e
      followTouch(target)
      const ours =
        e.touches.length === 1 &&
        sheet.dataset.state === "open" &&
        !target.closest(OWN_DRAG)
      touchStart = ours ? { x: e.touches[0].clientX, y: e.touches[0].clientY, target } : null
    }
    const onTouchMove = (e) => {
      const { clientX, clientY } = e.touches[0]
      if (touchStart) {
        const { x, y, target } = touchStart
        const right = Math.abs(clientX - x)
        const down = clientY - y
        if (Math.max(right, Math.abs(down)) < DECIDE_PX) return
        touchStart = null
        if (down > right && contentIsAtTop(target, sheet) && !isSelectingText(target, sheet)) {
          startDrag(clientY, e.timeStamp)
        }
      } else if (drag) {
        moveDrag(clientY, e.timeStamp)
      }
      if (drag && e.cancelable) e.preventDefault()
    }
    const onTouchEnd = (e) => {
      touchStart = null
      if (!drag) return
      if (e.cancelable) e.preventDefault() // no click on the button the drag started on
      endDrag(e.timeStamp)
    }
    const onTouchCancel = () => {
      touchStart = null
      if (drag) springBack()
    }

    const onPointerDown = (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || sheet.dataset.state !== "open") return
      handle.setPointerCapture?.(e.pointerId)
      startDrag(e.clientY, e.timeStamp)
    }
    const onPointerMove = (e) => {
      if (drag && e.pointerType === "mouse") moveDrag(e.clientY, e.timeStamp)
    }
    const onPointerUp = (e) => {
      if (drag && e.pointerType === "mouse") endDrag(e.timeStamp)
    }
    const onPointerCancel = (e) => {
      if (drag && e.pointerType === "mouse") springBack()
    }

    // Opened again while it was still sliding out: the same element, so start from the top
    const onAnimationStart = (e) => {
      if (e.target === sheet && sheet.dataset.state === "open" && !drag) place(null)
    }

    const touchListeners = [
      ["touchmove", onTouchMove, { passive: false }],
      ["touchend", onTouchEnd, { passive: false }],
      ["touchcancel", onTouchCancel],
    ]
    const listeners = [
      [sheet, "touchstart", onTouchStart, { passive: true }],
      [sheet, "animationstart", onAnimationStart],
      [handle, "pointerdown", onPointerDown],
      [handle, "pointermove", onPointerMove],
      [handle, "pointerup", onPointerUp],
      [handle, "pointercancel", onPointerCancel],
    ]
    listeners.forEach(([el, name, fn, options]) => el.addEventListener(name, fn, options))
    return () => {
      followTouch(null)
      listeners.forEach(([el, name, fn, options]) => el.removeEventListener(name, fn, options))
    }
  }, [handleRef, overlayRef, closeRef])
}

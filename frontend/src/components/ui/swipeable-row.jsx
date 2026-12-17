// A row that swipes left to delete. A half swipe rests open with the action showing; a full swipe
// (FULL_SWIPE of the row's width) runs it on release. Every use also needs a way to delete without
// swiping: a closed row's action isn't rendered, so keyboards and screen readers never meet it.
import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { Trash2Icon } from "lucide-react";
import { cn } from "../../lib/utils";

const ACTION_WIDTH = 88; // px, where an open row rests
const FULL_SWIPE = 0.6; // share of the row's width
const SCREEN_EDGE = 24; // px, belongs to the iOS back/forward swipe
const SLOP = 6; // px before a gesture counts as a swipe or a scroll
const TAP_DELAY = 400; // ms, within which a browser sends a tap's click
const SPRING = { type: "spring", stiffness: 400, damping: 35 };

// Phones, also in landscape, and tablets; not desktop-width windows with a mouse
const SWIPE_QUERY = "(max-width: 639px), (hover: none) and (pointer: coarse)";

function useCanSwipe() {
  const [canSwipe, setCanSwipe] = useState(() => window.matchMedia(SWIPE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(SWIPE_QUERY);
    const onChange = () => setCanSwipe(query.matches);
    onChange();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return canSwipe;
}

// Touches that closed an open row elsewhere. They may start a swipe, but press nothing.
const closingTouches = new WeakSet();

/** Drops what the browser sends when this touch turns out to be a tap: focus and the click. */
function swallowTap() {
  const swallow = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "click") stop();
  };
  const stop = () => {
    document.removeEventListener("mousedown", swallow, true);
    document.removeEventListener("click", swallow, true);
    endings.forEach(([name, fn]) => document.removeEventListener(name, fn, true));
  };
  const endings = [
    ["pointerdown", stop], // the next touch
    ["pointercancel", stop], // it became a scroll
    ["keydown", stop],
    ["pointerup", () => setTimeout(stop, TAP_DELAY)], // the click comes now, or it became a swipe
  ];
  document.addEventListener("mousedown", swallow, true);
  document.addEventListener("click", swallow, true);
  endings.forEach(([name, fn]) => document.addEventListener(name, fn, true));
}

/** `actionText` is what the action shows, `actionLabel` its accessible name. */
export function SwipeableRow({ children, onDelete, actionText = "Delete", actionLabel = actionText, className }) {
  const canSwipe = useCanSwipe();
  const reduceMotion = useReducedMotion();
  const rowRef = useRef(null);
  const gesture = useRef(null); // { pointerId, startX, startY, from, fullSwipe, swiping }
  const swallowClick = useRef(false); // the click a mouse sends after a swipe
  const x = useMotionValue(0);
  const revealed = useTransform(x, (value) => Math.max(0, -value));
  const [open, setOpen] = useState(false);
  const [showAction, setShowAction] = useState(false); // from the start of a swipe until closed again
  const [armed, setArmed] = useState(false); // letting go now deletes

  const settle = (nextOpen) => {
    setOpen(nextOpen);
    setArmed(false);
    const target = nextOpen ? -ACTION_WIDTH : 0;
    const onComplete = () => { if (!nextOpen) setShowAction(false); };
    if (reduceMotion) {
      x.set(target);
      onComplete();
    } else {
      animate(x, target, { ...SPRING, onComplete });
    }
  };

  const runAction = () => {
    settle(false);
    requestAnimationFrame(() => onDelete?.());
  };

  // A touch or a scroll elsewhere closes the row, so only one is ever open. A tap does nothing else.
  const settleRef = useRef(settle);
  settleRef.current = settle;
  useEffect(() => {
    if (!open) return undefined;
    const close = () => settleRef.current(false);
    const onPointerDown = (e) => {
      if (rowRef.current?.contains(e.target)) return;
      close();
      swallowTap();
      closingTouches.add(e);
      if (!e.target.closest("[data-swipeable-row]")) e.stopPropagation(); // another row may start a swipe with it
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  const onPointerDown = (e) => {
    if (open || closingTouches.has(e.nativeEvent)) e.stopPropagation(); // a tap only closes, it doesn't press what is in the row
    if (!canSwipe || gesture.current || e.button !== 0) return;
    if (!rowRef.current.contains(e.target)) return; // an open ⋯ menu: a portal, but still a React child
    if (e.clientX < SCREEN_EDGE || e.clientX > window.innerWidth - SCREEN_EDGE) return;
    gesture.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, swiping: false };
  };

  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    if (e.pointerType === "mouse" && e.buttons === 0) { // let go outside the row
      endGesture(e, false);
      return;
    }
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.swiping) {
      if (Math.hypot(dx, dy) < SLOP) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        gesture.current = null; // a scroll
        return;
      }
      x.stop();
      g.swiping = true;
      g.from = x.get();
      g.fullSwipe = Math.max(rowRef.current.offsetWidth * FULL_SWIPE, ACTION_WIDTH * 1.5);
      swallowClick.current = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setShowAction(true);
    }
    x.set(Math.min(0, g.from + dx));
    setArmed(-x.get() >= g.fullSwipe);
  };

  const endGesture = (e, released) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.pointerId) return;
    gesture.current = null;
    if (!g.swiping) return;
    setTimeout(() => { swallowClick.current = false; }, 0);
    const distance = -x.get();
    if (!released) settle(open);
    else if (distance >= g.fullSwipe) runAction();
    else settle(distance > ACTION_WIDTH * (open ? 0.75 : 0.5)); // a short way back closes an open row
  };

  const onClickCapture = (e) => {
    if (!open && !swallowClick.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (!swallowClick.current) settle(false);
  };

  return (
    <div ref={rowRef} data-swipeable-row className={cn("relative select-none touch-pan-y overflow-hidden", className)}>
      {showAction && (
        <motion.button
          type="button"
          data-testid="swipe-action"
          data-armed={armed}
          style={{ width: revealed }}
          className={cn(
            "absolute inset-y-0 right-0 flex overflow-hidden bg-destructive text-destructive-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:opacity-90",
            armed ? "justify-start" : "justify-end",
            !open && "pointer-events-none"
          )}
          onClick={runAction}
          aria-label={actionLabel}
          aria-hidden={!open}
          tabIndex={open ? 0 : -1}
        >
          <span
            className={cn(
              "flex h-full shrink-0 flex-col items-center justify-center gap-0.5 text-xs font-medium transition-transform motion-reduce:transition-none",
              armed && "scale-125"
            )}
            style={{ width: ACTION_WIDTH }}
          >
            <Trash2Icon className="h-5 w-5" aria-hidden="true" />
            {actionText}
          </span>
        </motion.button>
      )}

      <motion.div
        style={{ x }}
        className="relative w-full"
        onPointerDownCapture={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endGesture(e, true)}
        onPointerCancel={(e) => endGesture(e, false)}
        onClickCapture={onClickCapture}
      >
        {children}
      </motion.div>
    </div>
  );
}

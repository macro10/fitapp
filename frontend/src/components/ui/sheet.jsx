// Bottom sheet primitives. Every dialog/confirm in the app renders through these:
// drag handle (drag down to dismiss), safe-area bottom padding, >=44px close targets.
//   Sheet / SheetContent ...      general sheets (role="dialog"), with an X close button
//   ConfirmSheet                  confirm prompts (role="alertdialog"): destructive action
//                                 red on top, safe action bottom-most (most reachable)
import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { X } from "lucide-react"

import { cn } from "../../lib/utils"
import { buttonVariants } from "./button"

const DISMISS_DRAG_PX = 80

const overlayClass =
  "fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"

const contentClass =
  "fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-lg flex-col max-h-[90dvh] rounded-t-3xl border border-b-0 bg-raised text-raised-foreground shadow-raised " +
  "px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] focus:outline-none " +
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full data-[state=open]:duration-300 data-[state=closed]:duration-200"

// Drag-down-to-dismiss on the handle strip. `closeRef` is a Radix close/cancel button.
function useDragToDismiss(closeRef) {
  const [dragY, setDragY] = React.useState(0)
  const start = React.useRef(null)
  const distance = React.useRef(0) // latest drag distance; state can lag a fast flick

  const reset = () => {
    start.current = null
    distance.current = 0
    setDragY(0)
  }
  const onPointerDown = (e) => {
    start.current = e.clientY
    distance.current = 0
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e) => {
    if (start.current == null) return
    distance.current = Math.max(0, e.clientY - start.current)
    setDragY(distance.current)
  }
  const onPointerUp = (e) => {
    if (start.current == null) return
    if (e.clientY != null) distance.current = Math.max(0, e.clientY - start.current)
    const dismiss = distance.current > DISMISS_DRAG_PX
    reset()
    if (dismiss) closeRef.current?.click()
  }

  return {
    style: dragY ? { transform: `translateY(${dragY}px)`, transition: "none" } : undefined,
    // a cancelled gesture (system swipe, call) never dismisses
    handleProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: reset },
  }
}

function SheetHandle(props) {
  return (
    <div
      aria-hidden="true"
      data-testid="sheet-handle"
      className="-mx-5 flex h-7 shrink-0 cursor-grab touch-none items-center justify-center"
      {...props}
    >
      <div className="h-1.5 w-10 rounded-full bg-muted-foreground/40" />
    </div>
  )
}

const closeButtonClass =
  "absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"

/* ----------------------------- general sheet ----------------------------- */

const Sheet = DialogPrimitive.Root
const SheetTrigger = DialogPrimitive.Trigger
const SheetClose = DialogPrimitive.Close

const SheetContent = React.forwardRef(({ className, overlayClassName, children, style, ...props }, ref) => {
  const closeRef = React.useRef(null)
  const drag = useDragToDismiss(closeRef)
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={cn(overlayClass, overlayClassName)} />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(contentClass, className)}
        style={{ ...style, ...drag.style }}
        {...props}
      >
        <SheetHandle {...drag.handleProps} />
        <DialogPrimitive.Close ref={closeRef} className={closeButtonClass}>
          <X className="h-5 w-5" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
        {/* body scrolls so actions stay reachable on short screens / with the keyboard up */}
        <div className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
})
SheetContent.displayName = "SheetContent"

const SheetHeader = ({ className, ...props }) => (
  <div className={cn("flex flex-col gap-1.5 pb-4 pr-10 text-left", className)} {...props} />
)
SheetHeader.displayName = "SheetHeader"

// Actions stacked full-width. Confirms (ConfirmSheet) put the safe action last (bottom-most);
// form sheets put the submit first and Cancel last.
const SheetFooter = ({ className, ...props }) => (
  <div className={cn("flex flex-col gap-3 pt-4", className)} {...props} />
)
SheetFooter.displayName = "SheetFooter"

const SheetTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("text-lg font-semibold leading-tight tracking-tight", className)} {...props} />
))
SheetTitle.displayName = "SheetTitle"

const SheetDescription = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
))
SheetDescription.displayName = "SheetDescription"

const sheetButtonClass = "h-12 w-full rounded-xl text-base"

/* ----------------------------- confirm sheet ----------------------------- */

/**
 * Confirm prompt as a bottom sheet. Destructive action (red) above, safe action
 * bottom-most and focused by default.
 */
function ConfirmSheet({
  open,
  onOpenChange,
  title,
  description,
  icon: Icon,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
}) {
  const cancelRef = React.useRef(null)
  const drag = useDragToDismiss(cancelRef)
  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay className={overlayClass} onClick={() => onOpenChange?.(false)} />
        <AlertDialogPrimitive.Content
          className={cn(contentClass, "overflow-y-auto")}
          style={drag.style}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <SheetHandle {...drag.handleProps} />
          <div className="flex flex-col items-center gap-2 pb-5 pt-1 text-center">
            {Icon && (
              <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <Icon className="h-5 w-5" />
              </div>
            )}
            <AlertDialogPrimitive.Title className="text-lg font-semibold leading-tight tracking-tight">
              {title}
            </AlertDialogPrimitive.Title>
            {description && (
              <AlertDialogPrimitive.Description className="max-w-[36ch] text-sm text-muted-foreground">
                {description}
              </AlertDialogPrimitive.Description>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <AlertDialogPrimitive.Action
              className={cn(buttonVariants({ variant: "destructive" }), sheetButtonClass)}
              onClick={onConfirm}
            >
              {confirmLabel}
            </AlertDialogPrimitive.Action>
            <AlertDialogPrimitive.Cancel
              ref={cancelRef}
              autoFocus
              className={cn(buttonVariants({ variant: "outline" }), sheetButtonClass)}
            >
              {cancelLabel}
            </AlertDialogPrimitive.Cancel>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  ConfirmSheet,
  sheetButtonClass,
}

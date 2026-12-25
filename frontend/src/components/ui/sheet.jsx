// Bottom sheet primitives. Every dialog/confirm in the app renders through these:
// drag down to close (hooks/useSheetDrag), not a back step (ui/overlay-root), safe-area bottom padding, >=44px close targets.
//   Sheet / SheetContent ...      general sheets (role="dialog"), with an X close button. Standard layout:
//                                 <SheetContent title subtitle footer>: handle, title, optional one-line
//                                 subtitle, close, content, main action pinned at the bottom (SheetPinnedFooter)
//   ConfirmSheet                  confirm prompts (role="alertdialog"): destructive action
//                                 red on top, safe action bottom-most (most reachable)
import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { X } from "lucide-react"

import { withOverlay } from "./overlay-root"
import { useSheetDrag } from "../../hooks/useSheetDrag"
import { cn } from "../../lib/utils"
import { buttonVariants } from "./button"

const overlayClass =
  "fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"

const contentClass =
  "fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-lg flex-col max-h-[90dvh] rounded-t-3xl border border-b-0 bg-raised text-raised-foreground shadow-raised " +
  "px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] focus:outline-none " +
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-bottom-full data-[state=closed]:slide-out-to-bottom-full data-[state=open]:duration-300 data-[state=closed]:duration-200 motion-reduce:!animate-none"

// Must be a direct child of the sheet's content: dragging moves its parent element.
function SheetHandle({ overlayRef, closeRef }) {
  const handleRef = React.useRef(null)
  useSheetDrag({ handleRef, overlayRef, closeRef })
  return (
    <div
      ref={handleRef}
      aria-hidden="true"
      data-testid="sheet-handle"
      className="-mx-5 flex h-7 shrink-0 cursor-grab touch-none items-center justify-center"
    >
      <div className="h-1.5 w-10 rounded-full bg-muted-foreground/40" />
    </div>
  )
}

// One close style everywhere: a small gray circle inside a 44px target (looks the same hovered or not)
const closeButtonClass =
  "group absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
const closeCircleClass =
  "inline-flex h-8 w-8 items-center justify-center rounded-full bg-muted transition-colors group-hover:text-foreground"

/* ----------------------------- general sheet ----------------------------- */

const Sheet = withOverlay(DialogPrimitive.Root, "Sheet")
const SheetTrigger = DialogPrimitive.Trigger
const SheetClose = DialogPrimitive.Close

/** What was pressed to open a sheet; for an item of a menu, which is gone by then, the button of that menu. */
function openerOf(element) {
  const menu = element?.closest('[role="dialog"]')
  return (menu?.id && document.querySelector(`[aria-controls="${menu.id}"]`)) || element
}

/** Gives the focus back when a sheet closes; without a Radix trigger nothing would. */
function focusOpener(event, opener) {
  const { activeElement, body } = document
  if (activeElement !== body && !event.currentTarget.contains(activeElement)) return // moved on purpose
  // Its row may be gone after a confirm: then the page itself
  const target = opener?.isConnected ? opener : document.querySelector("main[tabindex]")
  target?.focus({ preventScroll: true })
}

/** Inside a sheet's content, so first rendered when it opens, before anything in it takes the focus. */
function RememberOpener({ openerRef }) {
  React.useState(() => { openerRef.current = openerOf(document.activeElement) })
  return null
}

/** Main action(s) kept in view at the bottom of a sheet while its content scrolls. */
const SheetPinnedFooter = ({ className, ...props }) => (
  <div
    data-testid="sheet-footer"
    className={cn("sticky bottom-0 z-10 -mx-5 flex flex-col gap-2 bg-raised px-5 pt-4", className)}
    {...props}
  />
)
SheetPinnedFooter.displayName = "SheetPinnedFooter"

/**
 * `title` (+ optional `subtitle`, `titleRef` to move the focus to it) gives the standard header;
 * `footer`: the main action, pinned at the bottom. Without them, callers lay out the children themselves.
 */
const SheetContent = React.forwardRef(({ className, overlayClassName, title, subtitle, titleRef, footer, headerAction, children, ...props }, ref) => {
  const openerRef = React.useRef(null)
  const closeRef = React.useRef(null)
  const overlayRef = React.useRef(null)
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay ref={overlayRef} className={cn(overlayClass, overlayClassName)} />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(contentClass, className)}
        onCloseAutoFocus={(event) => focusOpener(event, openerRef.current)}
        {...(title !== undefined && !subtitle ? { "aria-describedby": undefined } : {})}
        {...props}
      >
        <RememberOpener openerRef={openerRef} />
        <SheetHandle overlayRef={overlayRef} closeRef={closeRef} />
        <DialogPrimitive.Close ref={closeRef} className={closeButtonClass}>
          <span className={closeCircleClass}><X className="h-4 w-4" /></span>
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
        {/* a second round 44px control left of Close (e.g. the Stat Detail sheet's info button); the title keeps clear of both */}
        {headerAction && <div className="absolute right-[3.25rem] top-2">{headerAction}</div>}
        {/* header: at most a third of a short screen (large text), past that it scrolls, so content and actions keep their room */}
        {title !== undefined && (
          <SheetHeader className={cn("max-h-[35dvh] shrink-0 overflow-y-auto", headerAction && "pr-20")}>
            <SheetTitle ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="min-w-0 break-words text-[length:min(1.125rem,7vw)] focus:outline-none">{title}</SheetTitle>
            {subtitle && <SheetDescription>{subtitle}</SheetDescription>}
          </SheetHeader>
        )}
        {/* body scrolls so actions stay reachable on short screens / with the keyboard up */}
        <div className="-mx-5 min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-none px-5">
          {children}
          {footer && <SheetPinnedFooter>{footer}</SheetPinnedFooter>}
        </div>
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

const sheetButtonClass = "h-auto min-h-[3rem] w-full whitespace-normal rounded-xl px-4 py-2.5 text-center text-base leading-6"

/* ----------------------------- confirm sheet ----------------------------- */

/**
 * Confirm prompt as a bottom sheet. Destructive action (red) above, safe action
 * bottom-most and focused by default.
 */
const ConfirmRoot = withOverlay(AlertDialogPrimitive.Root, "ConfirmSheet")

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
  const overlayRef = React.useRef(null)
  const openerRef = React.useRef(null)
  return (
    <ConfirmRoot open={open} onOpenChange={onOpenChange}>
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay ref={overlayRef} className={overlayClass} onClick={() => onOpenChange?.(false)} />
        <AlertDialogPrimitive.Content
          className={cn(contentClass, "overflow-y-auto overscroll-none")}
          onCloseAutoFocus={(event) => focusOpener(event, openerRef.current)}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <RememberOpener openerRef={openerRef} />
          <SheetHandle overlayRef={overlayRef} closeRef={cancelRef} />
          <div className="flex flex-col items-center gap-2 pb-5 pt-1 text-center">
            {Icon && (
              <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <Icon className="h-5 w-5" />
              </div>
            )}
            <AlertDialogPrimitive.Title className="max-w-full break-words text-lg font-semibold leading-tight tracking-tight">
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
    </ConfirmRoot>
  )
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetPinnedFooter,
  SheetTitle,
  SheetDescription,
  ConfirmSheet,
  sheetButtonClass,
}

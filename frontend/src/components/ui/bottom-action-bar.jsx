import { useRef } from "react";
import { cn } from "../../lib/utils";
import { useToastOffset } from "../../hooks/useToastOffset";

/**
 * Sticky bottom bar for a screen's primary action, above the home indicator.
 * `primary` fills the width; `secondary` (optional) sits to its right.
 * `children` render as a row above the buttons (status, small actions).
 */
export function BottomActionBar({ primary, secondary, children, className }) {
  const ref = useRef(null);
  useToastOffset(ref);
  return (
    <div
      ref={ref}
      className={cn(
        "sticky bottom-0 z-20 border-t bg-background/95 backdrop-blur-sm",
        "px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]",
        className
      )}
    >
      {children && <div className="mb-3">{children}</div>}
      <div className="flex flex-wrap justify-end gap-2">
        <div className="min-w-0 flex-1 basis-24 [&>*]:w-full">{primary}</div>
        {secondary}
      </div>
    </div>
  );
}

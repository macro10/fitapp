import "@ncdai/react-wheel-picker/style.css";

import * as WheelPickerPrimitive from "@ncdai/react-wheel-picker";

import { cn } from "../../lib/utils"

function WheelPickerWrapper({
  className,
  ...props
}) {
  return (
    <WheelPickerPrimitive.WheelPickerWrapper
      className={cn(
        "w-56 rounded-lg border border-border bg-card px-1 num",
        "*:data-rwp:first:*:data-rwp-highlight-wrapper:rounded-s-md",
        "*:data-rwp:last:*:data-rwp-highlight-wrapper:rounded-e-md",
        className
      )}
      {...props} />
  );
}

function WheelPicker({
  classNames,
  ...props
}) {
  return (
    <WheelPickerPrimitive.WheelPicker
      classNames={{
        // Same size/weight as the highlighted row, so every row reads as the app font (lib default is 14px)
        optionItem: "text-base font-medium text-muted-foreground",
        highlightWrapper:
          "bg-accent text-foreground font-semibold",
        ...classNames,
      }}
      {...props} />
  );
}

export { WheelPicker, WheelPickerWrapper };

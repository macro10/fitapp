import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "./button";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { cn } from "../../lib/utils";

/**
 * ⋯ menu. `items`: [{ label, icon?: Component, onSelect, destructive? }].
 * `label` is the trigger's accessible name (e.g. "More actions").
 */
export function ActionMenu({ label = "More actions", items, className, align = "end" }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("h-11 w-11 shrink-0 text-muted-foreground", className)}
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="h-5 w-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className="w-56 p-1"
        role="menu"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        {items.map(({ label: itemLabel, icon: Icon, onSelect, destructive }) => (
          <Button
            key={itemLabel}
            role="menuitem"
            variant={destructive ? "ghostDestructive" : "ghost"}
            className="h-11 w-full justify-start"
            onClick={() => { setOpen(false); onSelect?.(); }}
          >
            {Icon && <Icon className="mr-2 h-4 w-4" />}
            {itemLabel}
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

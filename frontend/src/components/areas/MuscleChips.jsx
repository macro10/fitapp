// Top of the Area page: back, and a chip per muscle group. A chip replaces the page, so one back step still returns to
// where the user came from.
import { ChevronLeft } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useNav } from "../../contexts/NavigationContext";
import { cn } from "../../lib/utils";
import { AREA_GROUPS } from "../../utils/areaVerdict";

const PEEK = 60; // px of the chip before the selected one that stays in sight

export function MuscleChips({ group, onBack }) {
  const nav = useNav();
  const row = useRef(null);
  useLayoutEffect(() => {
    const chip = row.current?.querySelector("[aria-current]");
    if (chip) row.current.scrollLeft = chip.offsetLeft - row.current.offsetLeft - PEEK;
  }, [group]);
  return (
    <header className="sticky top-0 z-20 bg-background pt-[env(safe-area-inset-top,0px)]">
      <div className="mx-auto flex max-w-3xl items-center pl-1">
        <button type="button" aria-label="Back" onClick={onBack}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <nav ref={row} aria-label="Muscle groups"
          className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-2 pl-1 pr-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {AREA_GROUPS.map((name) => (
            <button key={name} type="button" aria-current={name === group ? "page" : undefined}
              onClick={() => name !== group && nav.replace(`/areas/${name}`)}
              className={cn(
                "min-h-[44px] shrink-0 rounded-full px-4 text-[15px] font-semibold capitalize",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                name === group ? "bg-foreground text-background" : "text-muted-foreground"
              )}>
              {name}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}

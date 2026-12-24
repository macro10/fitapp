// "More" on the logger's exercise screen: the controls used now and then, behind one button (calmer-screens rule 8).
// Weight step (per-unit steps), a typed weight with its other-unit line ("≈ 88.5 kg"), and the superset:
// members (tap to switch, hold to finish) and the action that adds one. The wheels behind show every change.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import { Button } from "../ui/button";
import { ChoiceGroup } from "../ui/choice-group";
import { Input } from "../ui/input";
import { Sheet, SheetContent } from "../ui/sheet";
import { cn } from "../../lib/utils";
import { maxWeight, snapWeight, weightSteps } from "../../utils/setEntry";
import { formatOtherUnitHint } from "../../utils/weight";
import { shortLiftName } from "../../utils/shortNames";
import { useKeyboardInset } from "../../hooks/useKeyboardInset";

const fmt = (n) => String(Number(n));

// Wait for the weight to settle before the other-unit hint is announced (no announcement per change).
const HINT_ANNOUNCE_MS = 600;

/** The weight in the other unit ("≈ 220.5 lb"), announced politely once it settles. */
function OtherUnitHint({ weight, unit }) {
  const hint = formatOtherUnitHint(weight, unit);
  const [announced, setAnnounced] = useState(hint);
  useEffect(() => {
    const t = setTimeout(() => setAnnounced(hint), HINT_ANNOUNCE_MS);
    return () => clearTimeout(t);
  }, [hint]);
  return (
    <>
      <p className="min-w-0 text-sm text-muted-foreground num [overflow-wrap:anywhere]" aria-hidden="true" data-testid="other-unit-hint">
        {hint}
      </p>
      <p className="sr-only" role="status" aria-live="polite" data-testid="other-unit-announce">{announced}</p>
    </>
  );
}

const LONG_PRESS_MS = 500;

/** A superset member: tap → `onSelect`; hold (touch/pen) or right-click/context
 * menu → `onFinish({ held })`. `onPressEnd` runs just after a press ends (after its click), so
 * the owner can ignore the click that closes a hold. */
function MemberChip({ name, current, finished, onSelect, onFinish, onPressEnd }) {
  const timerRef = useRef(null);
  const clear = () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  useEffect(() => clear, []);
  const pressEnded = () => {
    clear();
    setTimeout(() => onPressEnd?.(), 0); // after the click this release produces
  };
  return (
    <button
      type="button"
      aria-current={current ? "step" : undefined}
      data-finished={finished ? "true" : undefined}
      onPointerDown={(e) => {
        clear();
        onPressEnd?.();
        // mouse users finish via right-click; a slow click must still just switch
        if (e.pointerType === "mouse") return;
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          onFinish?.({ held: true });
        }, LONG_PRESS_MS);
      }}
      onPointerUp={pressEnded}
      onPointerCancel={pressEnded}
      onPointerLeave={clear}
      onContextMenu={(e) => {
        e.preventDefault();
        const holding = timerRef.current != null;
        clear();
        // a touch hold's context menu: its release may still click; right-click/keyboard: no click
        onFinish?.({ held: holding });
      }}
      onClick={() => onSelect?.()}
      className={cn(
        "min-h-[44px] select-none rounded-full border px-4 py-1.5 text-left text-sm [overflow-wrap:anywhere] [-webkit-touch-callout:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        current
          ? "border-primary bg-primary text-primary-foreground font-medium"
          : "bg-card text-foreground hover:bg-accent/50",
        finished && "line-through opacity-60"
      )}
    >
      {name}
      {finished && <span className="sr-only"> (finished)</span>}
    </button>
  );
}

const sectionLabel = "mb-1.5 text-sm font-medium";

/**
 * `weight` / `step` are what the wheels hold; `onWeightChange(w)` and `onStepChange(s, w)` (w = the weight to snap, a typed one included) change them at once.
 * A weight being typed is used on Enter (which also closes the sheet), on leaving the field and on closing; Escape drops it.
 * `members` (2+) = this exercise is in a superset: `onSelect(i)` / `onFinish(i, { held })` (chip hold, or the Finish button for the current one) / `onPressEnd`; `onAdd` adds a member.
 */
export function ExerciseMoreSheet({
  open, onOpenChange, weight, step, unit, label, onWeightChange, onStepChange,
  members = [], active = 0, finished = [], onSelect, onFinish, onPressEnd, onAdd,
}) {
  const fieldId = useId();
  // The sheet's element: it mounts a moment after `open` (portal), so effects that need it wait for it
  const sheetRef = useRef(null);
  const [sheetEl, setSheetEl] = useState(null);
  const setSheet = useCallback((el) => {
    sheetRef.current = el;
    setSheetEl(el);
  }, []);
  // What is being typed (null = nothing): also in a ref, so closing by Escape or outside reads the latest
  const [draft, setDraft] = useState(null);
  const draftRef = useRef(null);
  const type = (text) => {
    draftRef.current = text;
    setDraft(text);
  };
  // What the typed text would become on the wheel (snapped, within the unit's range); null = nothing usable
  const typedWeight = (text) => (text === null || text.trim() === "" ? null : snapWeight(text, undefined, unit));
  /** Ends the typing and returns the weight it gave (null = none). */
  const takeTyped = () => {
    const w = typedWeight(draftRef.current);
    type(null);
    return w;
  };
  const settle = (save) => {
    const w = takeTyped();
    if (save && w !== null && w !== weight) onWeightChange(w);
  };
  const close = () => {
    settle(true);
    onOpenChange(false);
  };

  // The keyboard must not cover the field: the sheet sits on top of it, and the field is scrolled into view
  const keyboard = useKeyboardInset(open);
  useEffect(() => {
    if (!keyboard.inset) return;
    const focused = document.activeElement;
    if (sheetRef.current?.contains(focused)) focused.scrollIntoView?.({ block: "nearest" });
  }, [keyboard.inset, keyboard.height]);

  // The window got shorter after the focus (keyboard that resizes the page, rotation): the field being typed in stays
  // fully in view. (A keyboard that only shrinks the visual viewport is the effect above.)
  useEffect(() => {
    if (!sheetEl) return undefined;
    const keepInView = () => {
      const focused = document.activeElement;
      if (focused?.tagName === "INPUT" && sheetEl.contains(focused)) focused.scrollIntoView?.({ block: "nearest" });
    };
    window.addEventListener("resize", keepInView);
    // the sheet's own height follows the window a little later: again once it has settled
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(keepInView) : null;
    observer?.observe(sheetEl);
    return () => {
      window.removeEventListener("resize", keepInView);
      observer?.disconnect();
    };
  }, [sheetEl]);

  const inSuperset = members.length >= 2;
  // The current member can be finished while another one is still going (what holding its chip does)
  const canFinish = inSuperset && !finished[active] && members.some((_, i) => i !== active && !finished[i]);
  const activeName = shortLiftName(members[active]) || "Exercise";
  // The other-unit line follows the typing; nothing usable typed → no line (never a wrong number)
  const hintWeight = draft === null ? weight : typedWeight(draft);

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <SheetContent
        ref={setSheet}
        title="More"
        // Escape closes the sheet and drops what was being typed (the sheet hears the key before the field does)
        onEscapeKeyDown={() => settle(false)}
        style={keyboard.inset ? { bottom: keyboard.inset, maxHeight: keyboard.height } : undefined}
      >
        <div className="space-y-5 pb-1 pt-1">
          <ChoiceGroup
            label="Weight step"
            size="md"
            value={step}
            // one change: a weight still being typed (no blur on iOS) goes with the step, which snaps it onto its grid
            onChange={(s) => onStepChange(s, takeTyped() ?? weight)}
            options={weightSteps(unit).map((s) => ({ value: s, label: <span className="num">{fmt(s)}</span>, ariaLabel: fmt(s) }))}
            groupClassName="min-h-[44px]"
          />

          <div>
            <label htmlFor={fieldId} className={cn(sectionLabel, "block")}>{label}</label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Input
                id={fieldId}
                type="number"
                inputMode="decimal"
                enterKeyHint="done"
                min={0}
                max={maxWeight(unit)}
                step="any"
                value={draft ?? fmt(weight)}
                onChange={(e) => type(e.target.value)}
                onFocus={(e) => {
                  e.target.select();
                  e.target.scrollIntoView?.({ block: "nearest" }); // short screens, large text
                }}
                onBlur={() => settle(true)}
                onKeyDown={(e) => { if (e.key === "Enter") close(); }}
                className="w-28 text-center text-lg font-semibold num md:text-lg"
              />
              <OtherUnitHint weight={hintWeight} unit={unit} />
            </div>
          </div>

          {(inSuperset || onAdd) && (
            <div>
              <p className={sectionLabel}>Superset</p>
              {inSuperset && (
                <>
                  <ol aria-label="Superset" className="flex flex-wrap gap-2">
                    {members.map((m, i) => (
                      <li key={m?.id ?? i} className="flex min-w-0">
                        <MemberChip
                          name={shortLiftName(m) || "Exercise"}
                          current={i === active}
                          finished={!!finished[i]}
                          onSelect={() => { close(); onSelect?.(i); }}
                          onFinish={(opts) => onFinish?.(i, opts)}
                          onPressEnd={onPressEnd}
                        />
                      </li>
                    ))}
                  </ol>
                  <p className="mb-3 mt-2 text-sm text-muted-foreground">Tap to switch, hold to finish.</p>
                  {canFinish && (
                    <Button
                      variant="outline"
                      className="mb-2 h-auto min-h-[44px] w-full whitespace-normal rounded-xl"
                      onClick={() => { close(); onFinish?.(active, { held: false }); }}
                    >
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Finish {activeName}
                    </Button>
                  )}
                </>
              )}
              {onAdd && (
                <Button variant="outline" className="h-auto min-h-[44px] w-full whitespace-normal rounded-xl" onClick={() => { close(); onAdd(); }}>
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {inSuperset ? "Add to superset" : "Start a superset"}
                </Button>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// Custom exercise bottom sheet: name + Kind (Strength/Cardio) + muscle group + "Uses body weight".
// Muscle group is an inline chip group (not a dropdown) so it can never cover Create/Cancel, and
// nothing is selected until the user picks one. Cardio hides it (sent as legs, ignored for cardio).
// Kind is fixed once created, so editing shows no toggle; `strengthOnly` (superset partner) hides it too.
// "Uses body weight" (strength, create only: the share is fixed afterwards) makes a Bodyweight
// Exercise: its card (figure + % + caption + slider, default 100%) opens with a height animation.
// "Uses a barbell" (strength, create and edit) sets equipment, so the exercise can earn Milestones; a
// Bodyweight Exercise never does, so turning on one switch turns the other off.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { BodyShareFigure } from "../ui/body-share-figure";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  sheetButtonClass,
} from "../ui/sheet";
import { useFormMemory } from "../../hooks/useFormMemory";
import { cn } from "../../lib/utils";
import { isCardio } from "../../utils/cardio";
import { SHARE_DEFAULT, SHARE_MAX, SHARE_MIN, SHARE_STEP, shareCaption } from "../../utils/bodyShare";

const GROUPS = ["chest", "back", "shoulders", "arms", "legs", "core"];
const KINDS = [["strength", "Strength"], ["cardio", "Cardio"]];
const SHARE_TICKS = Array.from({ length: (SHARE_MAX - SHARE_MIN) / SHARE_STEP + 1 }, (_, i) => SHARE_MIN + i * SHARE_STEP);
const sectionLabelClass = "text-xs font-medium uppercase tracking-wide text-muted-foreground";
const label = (g) => g.charAt(0).toUpperCase() + g.slice(1);
const chipClass = (selected) =>
  cn(
    "h-11 rounded-xl border text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-foreground hover:bg-accent"
  );

// `editing` = an existing custom exercise: the sheet prefills it and becomes "Edit custom exercise".
export default function CustomExerciseModal({ open, onClose, onCreate, initialName, editing, strengthOnly }) {
  const startName = ((editing ? editing.name : initialName) || "").trim();
  // What was typed comes back for the same exercise, or for a new one from the same search
  const [values, change, { restart, forget }] = useFormMemory(editing ? `exercise:${editing.id}` : `exercise:new:${startName}`, {
    name: startName,
    group: editing?.muscle_group || null,
    kind: isCardio(editing) ? "cardio" : "strength",
    usesBodyWeight: false,
    share: SHARE_DEFAULT,
    usesBarbell: editing?.equipment === "barbell",
  });
  const { name, group, usesBodyWeight, share, usesBarbell } = values;
  const kind = strengthOnly ? "strength" : values.kind;
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // sync guard: two taps in one tick both see saving=false
  const shareCardRef = useRef(null);

  // Prefill with whatever the user searched for when opening, or what they had typed before
  useEffect(() => {
    if (open) {
      restart();
      setSaving(false);
      savingRef.current = false;
    }
  }, [open, initialName, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  const cardio = kind === "cardio";

  // Once the share card has opened, bring it fully into view above the pinned buttons.
  useEffect(() => {
    if (!usesBodyWeight) return undefined;
    const t = setTimeout(() => shareCardRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }), 320);
    return () => clearTimeout(t);
  }, [usesBodyWeight]);
  const showBodyWeight = !editing && !cardio;
  const bodyweight = showBodyWeight && usesBodyWeight;
  const showBarbell = !cardio && editing?.body_weight_share == null;
  // Sent only when the switch changed it, so an edit never clears other equipment
  const barbellChanged = showBarbell && usesBarbell !== (editing?.equipment === "barbell");
  const canSave = useMemo(() => name.trim().length >= 2 && (cardio || !!group), [name, group, cardio]);

  // Fields are set on open (above), not here, so the form doesn't blank during the slide-out.
  const handleClose = () => onClose?.();

  // Waits for onCreate; it returns false on failure, which keeps the form open with its input.
  // `saving` blocks double taps (each would create a duplicate).
  const handleSave = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const now = Date.now();
    const ok = await onCreate?.({
      id: `custom-${now}`,
      name: name.trim(),
      muscle_group: cardio ? "legs" : group,
      isCustom: true,
      level: "beginner",
      primaryMuscles: [],
      secondaryMuscles: [],
      instructions: [],
      category: kind,
      images: [],
      body_weight_share: bodyweight ? share : null,
      ...(barbellChanged ? { equipment: usesBarbell ? "barbell" : null } : {}),
    });
    savingRef.current = false;
    setSaving(false);
    if (ok === false) return;
    forget();
    handleClose();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) handleClose(); }}>
      <SheetContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="flex min-h-full flex-col"
        >
          <SheetHeader>
            <SheetTitle>{editing ? "Edit custom exercise" : "Add custom exercise"}</SheetTitle>
            <SheetDescription>
              {editing
                ? cardio ? "Rename it." : "Rename it or change its muscle group."
                : "Create an exercise tailored to your routine."}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="custom-exercise-name" className={sectionLabelClass}>Exercise name</Label>
              <Input
                id="custom-exercise-name"
                autoFocus
                value={name}
                onChange={(e) => change({ name: e.target.value })}
                placeholder="e.g., Romanian Deadlift"
                className="h-11"
              />
            </div>

            {!editing && !strengthOnly && (
              <div className="space-y-2">
                <span id="custom-exercise-kind" className={sectionLabelClass}>
                  Kind
                </span>
                <div role="radiogroup" aria-labelledby="custom-exercise-kind" className="grid grid-cols-2 gap-2">
                  {KINDS.map(([value, text]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={kind === value}
                      onClick={() => change({ kind: value })}
                      className={chipClass(kind === value)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!cardio && (
              <div className="space-y-2">
                <span id="custom-exercise-group" className={sectionLabelClass}>
                  Muscle group
                </span>
                <div role="radiogroup" aria-labelledby="custom-exercise-group" className="grid grid-cols-3 gap-2">
                  {GROUPS.map((g) => {
                    const selected = group === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => change({ group: g })}
                        className={chipClass(selected)}
                      >
                        {label(g)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showBarbell && (
              <div className="flex min-h-[44px] items-center justify-between gap-4">
                <div className="min-w-0">
                  <Label htmlFor="custom-exercise-barbell" className="text-sm font-medium">
                    Uses a barbell
                  </Label>
                  <p id="custom-exercise-barbell-help" className="mt-1 text-xs text-muted-foreground">
                    Best lifts shows the plate and body weight marks you reach.
                  </p>
                </div>
                <Switch
                  id="custom-exercise-barbell"
                  checked={usesBarbell}
                  onCheckedChange={(on) => {
                    change(on ? { usesBarbell: true, usesBodyWeight: false } : { usesBarbell: false });
                  }}
                  aria-describedby="custom-exercise-barbell-help"
                />
              </div>
            )}

            {showBodyWeight && (
              <div>
                <div className="flex min-h-[44px] items-center justify-between gap-4">
                  <div className="min-w-0">
                    <Label htmlFor="custom-exercise-bodyweight" className="text-sm font-medium">
                      Uses body weight
                    </Label>
                    <p id="custom-exercise-bodyweight-help" className="mt-1 text-xs text-muted-foreground">
                      Each set counts a share of your body weight.
                    </p>
                  </div>
                  <Switch
                    id="custom-exercise-bodyweight"
                    checked={usesBodyWeight}
                    onCheckedChange={(on) => {
                      change(on ? { usesBodyWeight: true, usesBarbell: false } : { usesBodyWeight: false });
                    }}
                    aria-describedby="custom-exercise-bodyweight-help"
                  />
                </div>

                {/* grid-rows 0fr -> 1fr animates the card's height open/closed; closed is inert */}
                <div
                  className={cn(
                    "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                    usesBodyWeight ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  )}
                  aria-hidden={!usesBodyWeight}
                  inert={usesBodyWeight ? undefined : ""}
                  data-testid="body-weight-share-card-wrap"
                >
                  <div className="min-h-0 overflow-hidden">
                    <section
                      ref={shareCardRef}
                      aria-label="Body weight share"
                      className="mt-3 scroll-mb-36 rounded-xl border bg-card px-4 pb-3 pt-4"
                    >
                      <div className="flex items-center gap-5">
                        <BodyShareFigure share={share} height={96} />
                        <div className="min-w-0">
                          <p className={sectionLabelClass}>Share of body weight</p>
                          <p className="mt-1 text-4xl font-bold leading-none tabular-nums" data-testid="share-value">
                            {share}%
                          </p>
                          <p className="mt-2 min-h-[1.25rem] text-sm text-muted-foreground" data-testid="share-caption">
                            {shareCaption(share)}
                          </p>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={SHARE_MIN}
                        max={SHARE_MAX}
                        step={SHARE_STEP}
                        value={share}
                        onChange={(e) => change({ share: Number(e.target.value) })}
                        aria-label="Body weight share"
                        aria-valuetext={`${share}% of body weight`}
                        className="mb-1 mt-3 block h-11 w-full cursor-pointer accent-primary"
                      />
                      <div className="flex justify-between px-[7px]" aria-hidden="true">
                        {SHARE_TICKS.map((t) => (
                          <span
                            key={t}
                            className={cn(
                              "w-px rounded-full",
                              t % 50 === 0 ? "h-2 bg-muted-foreground/60" : "h-1.5 bg-muted-foreground/30"
                            )}
                          />
                        ))}
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground tabular-nums" aria-hidden="true">
                        <span>{SHARE_MIN}%</span>
                        <span>{SHARE_MAX}%</span>
                      </div>
                    </section>
                  </div>
                </div>
              </div>
            )}
          </div>

          <SheetFooter className="sticky bottom-0 -mx-5 bg-raised px-5">
            <Button type="submit" className={sheetButtonClass} disabled={!canSave || saving}>
              {saving ? "Saving…" : editing ? "Save" : "Create"}
            </Button>
            <Button type="button" variant="outline" className={sheetButtonClass} onClick={() => {
                forget(); // Cancel drops what was typed; any other way of closing keeps it
                handleClose();
              }}>
              Cancel
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

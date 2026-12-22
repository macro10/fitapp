import { useState } from "react";
import { useMinuteClock } from "../hooks/useMinuteClock";
import { useScreenState } from "../contexts/NavigationContext";
import { ChevronDown, PlayIcon, Trash2Icon } from "lucide-react";
import { SwipeableRow } from "./ui/swipeable-row";
import { LinkCard } from "./ui/link-card";
import { ActionMenu } from "./ui/action-menu";
import { ConfirmSheet } from "./ui/sheet";
import { cn } from "../lib/utils";
import { pruneEmptyDrafts, sortByLastUpdated, deleteDraft, draftExerciseCount, draftDisplayName } from "../utils/workoutDrafts";
import { formatElapsed } from "../utils/workoutWeeks";

function DeleteDraftDialog({ open, onOpenChange, onConfirm, name }) {
  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      icon={Trash2Icon}
      title={`Delete in-progress “${name}”?`}
      description="The logged sets in this workout will be lost."
      confirmLabel="Delete"
      cancelLabel="Keep"
      onConfirm={onConfirm}
    />
  );
}

/** One draft: tap to resume, swipe or ⋯ → delete (with confirm). `primary` = the banner. */
function DraftRow({ draft, now, primary, onDelete }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const name = draftDisplayName(draft);
  const elapsed = formatElapsed(draft.createdAt, now);
  const count = draftExerciseCount(draft);

  return (
    <div data-testid="draft-card">
      <SwipeableRow onDelete={() => setConfirmOpen(true)} className="rounded-2xl">
        <LinkCard
          chevron={false}
          to={`/log/${encodeURIComponent(draft.id)}`}
          aria-label={`Resume ${name}`}
          className={cn("gap-1 py-2 pl-4 pr-1", primary && "border-primary/40 bg-primary/10 ring-1 ring-primary/20")}
          linkClassName="flex min-h-[2.5rem] items-center gap-3 whitespace-normal font-normal"
          actions={(
            <ActionMenu
              label={`More actions for ${name}`}
              items={[{ label: "Delete draft", icon: Trash2Icon, destructive: true, onSelect: () => setConfirmOpen(true) }]}
            />
          )}
          title={(
            <>
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                  primary ? "bg-primary text-primary-foreground" : "bg-muted text-foreground/80"
                )}
                aria-hidden
              >
                <PlayIcon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 text-sm font-semibold">
                  <span className="truncate">
                    {primary && <span className="text-primary">Resume </span>}
                    {name}
                  </span>
                  {primary && elapsed && <span className="shrink-0 whitespace-pre text-muted-foreground num">{` · ${elapsed}`}</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground num">
                  {primary || !elapsed ? "" : `${elapsed} · `}{count} {count === 1 ? "exercise" : "exercises"}
                </span>
              </span>
            </>
          )}
        />
      </SwipeableRow>
      <DeleteDraftDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={() => onDelete(draft.id)}
        name={name}
      />
    </div>
  );
}

/**
 * In-progress workouts (drafts): the most recently updated (same as the resume bar) as a "Resume" banner, the rest collapsed
 * under an "N more drafts" row. Empty drafts are dropped.
 */
export default function DraftWorkoutList() {
  const now = useMinuteClock();
  const [drafts, setDrafts] = useState(() => sortByLastUpdated(pruneEmptyDrafts()));
  const [expanded, setExpanded] = useScreenState("drafts-expanded", false);

  if (drafts.length === 0) return null;

  const handleDelete = (id) => {
    deleteDraft(id);
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const [first, ...rest] = drafts;

  return (
    <section aria-label="In-progress workouts" className="mb-5 space-y-2">
      <DraftRow draft={first} now={now} primary onDelete={handleDelete} />
      {rest.length > 0 && (
        <>
          <button
            type="button"
            className="flex h-11 w-full items-center justify-between rounded-xl px-4 text-sm text-muted-foreground hover:bg-accent"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <span>{rest.length} more {rest.length === 1 ? "draft" : "drafts"}</span>
            <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} aria-hidden />
          </button>
          {expanded && (
            <div className="space-y-2">
              {rest.map((d) => (
                <DraftRow key={d.id} draft={d} now={now} onDelete={handleDelete} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

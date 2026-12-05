import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { SwipeableRow } from "./ui/swipeable-row";
import { Trash2Icon, PlayIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { pruneEmptyDrafts, deleteDraft, draftExerciseCount, DEFAULT_WORKOUT_NAME } from "../utils/workoutDrafts";
import { formatShortDate } from "../utils/formatDate";

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function DeleteDraftDialog({ open, onOpenChange, onConfirm, name }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader className="text-center space-y-2">
          <div className="mx-auto h-10 w-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
            <Trash2Icon className="h-5 w-5" />
          </div>
          <AlertDialogTitle>Delete in-progress “{name}”?</AlertDialogTitle>
          <AlertDialogDescription className="max-w-[32ch] mx-auto">
            The logged sets in this workout will be lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-3">
          <AlertDialogCancel autoFocus className="flex-1 h-12 rounded-xl">
            Keep
          </AlertDialogCancel>
          <AlertDialogAction
            className="flex-1 h-12 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={onConfirm}
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DraftWorkoutCard({ draft, onResume, onDelete }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const name = (draft.name || "").trim() || DEFAULT_WORKOUT_NAME;
  const count = draftExerciseCount(draft);

  return (
    <div data-testid="draft-card">
      <SwipeableRow onDelete={() => setConfirmOpen(true)} className="mb-4 rounded-2xl">
        <Card className="group relative rounded-2xl border border-primary/40 bg-card/60 hover:bg-card transition-all hover:shadow-xl ring-1 ring-primary/30">
          <CardHeader className="py-4">
            <div className="flex items-start">
              <button
                type="button"
                className="flex-1 text-left"
                onClick={() => onResume(draft.id)}
                aria-label={`Resume ${name}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle className="text-base font-semibold tracking-tight">{name}</CardTitle>
                    <p className="text-sm text-foreground/70">
                      Started {formatShortDate(draft.createdAt)}, {formatTime(draft.createdAt)}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 shrink-0 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary border border-primary/40">
                    <PlayIcon className="h-3 w-3" />
                    In progress
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/10 px-2.5 py-1 text-xs text-foreground/80">
                    <span className="font-semibold tabular-nums">{count}</span>
                    <span className="text-foreground/60">ex</span>
                  </span>
                </div>
              </button>
              <Button
                variant="ghostDestructive"
                size="icon"
                className="h-9 w-9 ml-2"
                onClick={(e) => { e.stopPropagation(); setConfirmOpen(true); }}
                aria-label={`Delete in-progress ${name}`}
              >
                <Trash2Icon className="h-5 w-5" />
              </Button>
            </div>
          </CardHeader>
        </Card>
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

/** In-progress workouts (drafts) as resumable cards, newest first. Empty drafts are dropped. */
export default function DraftWorkoutList() {
  const navigate = useNavigate();
  const [drafts, setDrafts] = useState(() => pruneEmptyDrafts());

  if (drafts.length === 0) return null;

  const handleDelete = (id) => {
    deleteDraft(id);
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  return (
    <section aria-label="In-progress workouts" className="mb-4">
      {drafts.map((d) => (
        <DraftWorkoutCard
          key={d.id}
          draft={d}
          onResume={(id) => navigate(`/log/${encodeURIComponent(id)}`)}
          onDelete={handleDelete}
        />
      ))}
    </section>
  );
}

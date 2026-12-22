// Templates tab of the exercise selector: tap a row to start a workout from it;
// delete via swipe or ⋯ (bottom-sheet confirm).
import { useEffect, useId, useState } from "react";
import { LayoutList, Trash2Icon } from "lucide-react";
import { getTemplates, deleteTemplate } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { ConfirmSheet } from "../ui/sheet";
import { SwipeableRow } from "../ui/swipeable-row";
import { LinkRow } from "../ui/link-card";
import { ActionMenu } from "../ui/action-menu";
import { SectionLabel } from "../ui/section-label";

function DeleteTemplateDialog({ open, template, onOpenChange, onConfirm }) {
  return (
    <ConfirmSheet
      open={open}
      onOpenChange={onOpenChange}
      icon={Trash2Icon}
      title={`Delete template “${template?.name ?? ""}”?`}
      description="Workouts you already logged from it are kept."
      confirmLabel="Delete"
      cancelLabel="Keep"
      onConfirm={onConfirm}
    />
  );
}

const exerciseNames = (t) =>
  (t.exercises || []).map((te) => te?.exercise?.name).filter(Boolean).join(", ");

function TemplateRow({ template, onPick, onDelete }) {
  const count = (template.exercises || []).length;
  const preview = exerciseNames(template);
  return (
    <li data-testid="template-row">
      <SwipeableRow onDelete={onDelete} actionLabel={`Delete template ${template.name}`}>
        <LinkRow
          onOpen={() => onPick(template)}
          aria-label={`Start ${template.name}`}
          className="gap-1 bg-card py-2 pl-4 pr-1"
          linkClassName="flex min-h-[2.5rem] items-center gap-3 whitespace-normal font-normal"
          actions={(
            <ActionMenu
              label={`More actions for ${template.name}`}
              items={[{ label: "Delete template", icon: Trash2Icon, destructive: true, onSelect: onDelete }]}
            />
          )}
          title={(
            <>
              <LayoutList className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-medium">{template.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground num">
                    {count} {count === 1 ? "exercise" : "exercises"}
                  </span>
                </span>
                {preview && (
                  <span className="block truncate text-sm text-muted-foreground">{preview}</span>
                )}
              </span>
            </>
          )}
        />
      </SwipeableRow>
    </li>
  );
}

export default function TemplatePicker({ onPick }) {
  const [templates, setTemplates] = useState(null); // null = loading
  const [pendingDelete, setPendingDelete] = useState(null); // kept through the close animation
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { toast } = useToast();
  const listHeadingId = useId();

  useEffect(() => {
    let alive = true;
    getTemplates()
      .then((data) => { if (alive) setTemplates(Array.isArray(data) ? data : data?.results || []); })
      .catch(() => { if (alive) setTemplates([]); });
    return () => { alive = false; };
  }, []);

  const handleDelete = async () => {
    const template = pendingDelete;
    setConfirmOpen(false);
    if (!template) return;
    const removeRow = () => setTemplates((prev) => (prev || []).filter((t) => t.id !== template.id));
    try {
      await deleteTemplate(template.id);
      removeRow();
      toast({ title: "Template deleted", variant: "success", duration: 2000 });
    } catch (err) {
      if (err?.response?.status === 404) { removeRow(); return; } // already gone (deleted elsewhere)
      toast({
        title: "Error",
        description: "Failed to delete template. Please try again.",
        variant: "destructive",
        duration: 3000,
      });
      console.error("Error deleting template:", err);
    }
  };

  if (templates === null) {
    return <p className="p-4 text-center text-sm text-muted-foreground">Loading templates…</p>;
  }

  return (
    <section aria-label="Templates" className="pt-1">
      {templates.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <p className="font-medium">No templates yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Finish a workout and save it as a template to start from it here.
          </p>
        </div>
      ) : (
        <section aria-labelledby={listHeadingId}>
          <SectionLabel as="h3" id={listHeadingId} className="px-1">Your templates</SectionLabel>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {templates.map((t) => (
              <TemplateRow
                key={t.id}
                template={t}
                onPick={onPick}
                onDelete={() => { setPendingDelete(t); setConfirmOpen(true); }}
              />
            ))}
          </ul>
          <p className="mt-2 px-1 text-sm text-muted-foreground">Save a finished workout as a template to add it here.</p>
        </section>
      )}
      <DeleteTemplateDialog
        open={confirmOpen}
        template={pendingDelete}
        onOpenChange={setConfirmOpen}
        onConfirm={handleDelete}
      />
    </section>
  );
}

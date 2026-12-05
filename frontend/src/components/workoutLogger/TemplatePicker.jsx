// "Start from template" list on the workout start screen. Hidden when the user has no templates.
import { useEffect, useState } from "react";
import { LayoutList, Trash2Icon } from "lucide-react";
import { getTemplates, deleteTemplate } from "../../api";
import { useToast } from "../../hooks/use-toast";
import { Button } from "../ui/button";
import { ConfirmSheet } from "../ui/sheet";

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

export default function TemplatePicker({ onPick }) {
  const [templates, setTemplates] = useState([]);
  const [pendingDelete, setPendingDelete] = useState(null); // kept through the close animation
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    let alive = true;
    getTemplates()
      .then((data) => { if (alive) setTemplates(Array.isArray(data) ? data : data?.results || []); })
      .catch(() => {}); // no templates section if they can't be loaded
    return () => { alive = false; };
  }, []);

  const handleDelete = async () => {
    const template = pendingDelete;
    setConfirmOpen(false);
    if (!template) return;
    const removeRow = () => setTemplates((prev) => prev.filter((t) => t.id !== template.id));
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

  if (templates.length === 0) return null;

  return (
    <section aria-label="Start from template" className="pt-3 pb-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2 px-1">
        Start from template
      </h2>
      <div className="space-y-2">
        {templates.map((t) => {
          const count = (t.exercises || []).length;
          return (
            <div key={t.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPick(t)}
                className="flex-1 flex items-center justify-between rounded-xl border border-primary/40 bg-primary/5 p-3 text-left transition-colors hover:bg-primary/10"
                aria-label={`Start ${t.name}`}
              >
                <span className="flex items-center gap-2 font-medium">
                  <LayoutList className="h-4 w-4 text-primary" />
                  {t.name}
                </span>
                <span className="text-sm text-muted-foreground">
                  {count} {count === 1 ? "exercise" : "exercises"}
                </span>
              </button>
              <Button
                type="button"
                variant="ghostDestructive"
                size="icon"
                className="h-9 w-9 shrink-0"
                onClick={() => { setPendingDelete(t); setConfirmOpen(true); }}
                aria-label={`Delete template ${t.name}`}
              >
                <Trash2Icon className="h-5 w-5" />
              </Button>
            </div>
          );
        })}
      </div>
      <DeleteTemplateDialog
        open={confirmOpen}
        template={pendingDelete}
        onOpenChange={setConfirmOpen}
        onConfirm={handleDelete}
      />
    </section>
  );
}

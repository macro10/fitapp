// "Start from template" list on the workout start screen. Hidden when the user has no templates.
import { useEffect, useState } from "react";
import { LayoutList } from "lucide-react";
import { getTemplates } from "../../api";

export default function TemplatePicker({ onPick }) {
  const [templates, setTemplates] = useState([]);

  useEffect(() => {
    let alive = true;
    getTemplates()
      .then((data) => { if (alive) setTemplates(Array.isArray(data) ? data : data?.results || []); })
      .catch(() => {}); // no templates section if they can't be loaded
    return () => { alive = false; };
  }, []);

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
            <button
              key={t.id}
              type="button"
              onClick={() => onPick(t)}
              className="w-full flex items-center justify-between rounded-xl border border-primary/40 bg-primary/5 p-3 text-left transition-colors hover:bg-primary/10"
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
          );
        })}
      </div>
    </section>
  );
}

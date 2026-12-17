import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useCrew } from "../../hooks/useCrew";
import { CREW_PATH } from "../../utils/crew";

/** Row on Manage friends to the crew's page; the way to start one after "Not now". */
export default function CrewLink() {
  const { data } = useCrew();
  const label = !data ? "Crew" : data.crew ? data.crew.name : "Start a crew";
  return (
    <Link
      to={CREW_PATH}
      className="mb-6 flex min-h-[44px] items-center justify-between gap-3 rounded-xl border bg-card px-3 py-2 font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 truncate">{label}</span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

// A workout's Personal Records as badges (Feed Item card, friend's read-only workout).
// `prs` = the social payload's [{exercise_id, exercise_name, kind, value|null, unit}]; weights come in lb
// and are shown in the viewer's Weight Unit. value null (a friend's bodyweight Est. 1RM, ADR 0004/0003)
// → badge without a number. `limit` shows the first N then "+N more".
import { Trophy } from "lucide-react";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { formatPrValue, PR_LABEL } from "../../utils/exerciseDetail";

export function prBadgeText(pr, unit) {
  const label = `${pr.exercise_name} · ${PR_LABEL[pr.kind] || pr.kind}`;
  return pr.value == null ? label : `${label} ${formatPrValue(pr, pr.value, unit)}`;
}

const chip = "inline-flex max-w-full items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[0.6875rem] font-medium text-amber-700 dark:text-amber-400";

export default function PrBadges({ prs, limit = Infinity, className = "" }) {
  const unit = useWeightUnit();
  if (!Array.isArray(prs) || prs.length === 0) return null;
  const shown = prs.slice(0, limit);
  const more = prs.length - shown.length;
  return (
    <ul aria-label="PR badges" className={`flex flex-wrap gap-1 ${className}`}>
      {shown.map((pr) => (
        <li key={`${pr.exercise_id}-${pr.kind}`} data-testid="pr-badge" className={chip}>
          <Trophy className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{prBadgeText(pr, unit)}</span>
        </li>
      ))}
      {more > 0 && (
        <li data-testid="pr-badge-more" className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
          +{more} more
        </li>
      )}
    </ul>
  );
}

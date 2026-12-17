// A workout's Personal Records as badges (a workout opened from the Feed).
// `prs` = the social payload's [{exercise_id, exercise_name, kind, value|null, unit}]; weights come in lb
// and are shown in the viewer's Weight Unit. value null (a friend's bodyweight Est. 1RM, ADR 0004/0003)
// → badge without a number.
import { Trophy } from "lucide-react";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { formatPrValue, PR_LABEL } from "../../utils/exerciseDetail";

export function prBadgeText(pr, unit) {
  const label = `${pr.exercise_name} · ${PR_LABEL[pr.kind] || pr.kind}`;
  return pr.value == null ? label : `${label} ${formatPrValue(pr, pr.value, unit)}`;
}

const chip = "inline-flex max-w-full items-center gap-1 rounded-xl bg-primary/10 px-2 py-0.5 text-[0.6875rem] font-medium text-primary";

export default function PrBadges({ prs }) {
  const unit = useWeightUnit();
  if (!Array.isArray(prs) || prs.length === 0) return null;
  return (
    <ul aria-label="PR badges" className="flex flex-wrap gap-1">
      {prs.map((pr) => (
        <li key={`${pr.exercise_id}-${pr.kind}`} data-testid="pr-badge" className={chip}>
          <Trophy className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{prBadgeText(pr, unit)}</span>
        </li>
      ))}
    </ul>
  );
}

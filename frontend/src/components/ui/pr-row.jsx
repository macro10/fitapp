// One PR line: "Heaviest            185 lb · prev 175 lb". Gold only on the optional trophy (ui/pr-mark);
// label, value and previous best stay neutral. prRowProps(pr, unit) builds the texts from a records/feed PR.
import { cn } from "../../lib/utils";
import { formatPrValue, PR_LABEL } from "../../utils/exerciseDetail";
import PrMark from "./pr-mark";

export function prRowProps(pr, unit = "lb") {
  return {
    label: PR_LABEL[pr.kind] || pr.kind,
    value: pr.value == null ? null : formatPrValue(pr, pr.value, unit),
    prev: pr.previous_best == null ? null : formatPrValue(pr, pr.previous_best, unit),
  };
}

export function PrRow({ label, value, prev, sub, mark = false, className, ...rest }) {
  return (
    <div {...rest} className={cn("flex flex-wrap items-baseline justify-between gap-x-3 text-sm", className)}>
      <span className="flex min-w-0 items-baseline gap-1.5 text-muted-foreground">
        {mark && <PrMark className="self-center" />}
        <span className="break-words">{label}</span>
        {sub && <span className="text-xs">{sub}</span>}
      </span>
      {value && (
        <span className="ml-auto min-w-0 text-right tabular-nums">
          <span className="whitespace-nowrap font-semibold text-foreground">{value}</span>
          {prev && " "}
          {prev && (
            <span className="whitespace-nowrap text-muted-foreground">
              <span aria-hidden="true">· prev</span><span className="sr-only">, previous best</span> <span className="whitespace-nowrap">{prev}</span>
            </span>
          )}
        </span>
      )}
    </div>
  );
}

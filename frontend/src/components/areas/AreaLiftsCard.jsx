// "<Group> lifts" on the Area page: the lifts of this area done lately, each with its best set and a trend word.
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { areaLiftsTitle, bestSetLine, liftRowLabel, trendWord } from "../../utils/areaVerdict";
import { shortLiftName } from "../../utils/shortNames";
import { cn } from "../../lib/utils";
import { LinkRow } from "../ui/link-card";
import { SectionLabel } from "../ui/section-label";

// Sizes follow the text size (rem) but are capped by the viewport, so one long word ("Alternating") still fits a
// 320 px line at 200% text and is never split; names wrap between words and the trend word drops under the name.
const NAME_SIZE = "text-[length:min(0.875rem,5.25vw)]";
const DETAIL_SIZE = "text-[length:min(0.8125rem,4.875vw)]";

export function AreaLiftsCard({ group, lifts }) {
  const unit = useWeightUnit();
  if (!lifts?.length) return null;
  return (
    <section aria-labelledby="area-lifts-title" className="space-y-2">
      <SectionLabel id="area-lifts-title" className="mb-0">{areaLiftsTitle(group)}</SectionLabel>
      <div className="divide-y overflow-hidden rounded-2xl border bg-card">
        {lifts.map((lift) => {
          const name = shortLiftName(lift, { among: lifts });
          const setLine = bestSetLine(lift.best_set, unit);
          const word = trendWord(lift);
          return (
            <LinkRow
              key={lift.exercise_id}
              to={`/exercises/${lift.exercise_id}`}
              afterRound="focus-visible:after:ring-inset"
              linkClassName={`flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 font-medium ${NAME_SIZE}`}
              aria-label={liftRowLabel(name, setLine, word)}
              title={(
                <>
                  <span className="min-w-0 break-words">{name}</span>
                  {word && (
                    <span className={cn("whitespace-nowrap font-medium", DETAIL_SIZE, lift.trend === "rising" ? "text-primary" : "text-muted-foreground")}>
                      {word}
                    </span>
                  )}
                </>
              )}
            >
              {setLine && <p className={cn("break-words tabular-nums text-muted-foreground", DETAIL_SIZE)}>{setLine}</p>}
            </LinkRow>
          );
        })}
      </div>
    </section>
  );
}

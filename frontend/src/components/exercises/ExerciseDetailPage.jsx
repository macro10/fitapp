// Exercise detail page (/exercises/:id): the user's records of one exercise from the records
// endpoint (best est. 1RM, PR events, per-workout chart series; weights in lb, distances in km)
// plus recent sessions from the history endpoint. Current bests first (Current Est. 1RM with the all-time value
// beside it, % row, the other kinds as rows; set, dates and PR history in the Stat Detail sheet), then the chart, recent sessions and How to
// (which leads the page while there is nothing logged). Everything in the Weight Unit.
// Back returns to the previous screen (an in-progress workout draft persists on its own).
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { e1rmReference, ProgressChart } from "./ProgressChart";
import { SectionLabel } from "../ui/section-label";
import { SessionHistory } from "../ui/session-history";
import { cardioMetrics, cardioRows, strengthMetrics, strengthRows } from "../../utils/sessionHistory";
import { getBestLifts, getExerciseHistory, getExerciseRecords } from "../../api";
import { useExercises } from "../../contexts/ExerciseContext";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useKeptData } from "../../hooks/useKeptData";
import { exerciseKey } from "../../utils/keptWorkouts";
import { TopBar } from "../ui/top-bar";
import { formatShortDate } from "../../utils/formatDate";
import { convertWeight, formatWeight } from "../../utils/weight";
import { formatDistance, isCardio, isCardioEntry } from "../../utils/cardio";
import { convertDistance } from "../../utils/finishSummary";
import { isBodyweight } from "../../utils/setLoad";
import { HowToSection } from "./HowTo";
import { NextTimeCard } from "./NextTimeCard";
import { BodyShareFigure } from "../ui/body-share-figure";
import { shareCaption } from "../../utils/bodyShare";
import { allTimeLine, compactPercents, formatPrValue, linkSessionRows, PR_LABEL } from "../../utils/exerciseDetail";
import { currentE1rmStat, prHistoryStat } from "../../utils/statDetail";
import { StatDetailSheet } from "../ui/stat-detail-sheet";
import { toDateKey } from "../../utils/bodyWeight";
import { LoadError } from "../ui/load-error";
import { LinkRow } from "../ui/link-card";
import { useBack, useSheetState } from "../../contexts/NavigationContext";


// Records + recent sessions of exercise `id`; `reload` refetches both.
function useExerciseDetail(id) {
  const { data, status, error, reload } = useKeptData(exerciseKey(id), async () => {
    if (id == null) return null;
    try {
      const [records, sessions] = await Promise.all([getExerciseRecords(id, toDateKey()), getExerciseHistory(id)]);
      return { records: records || {}, sessions: Array.isArray(sessions) ? sessions : [] };
    } catch (err) {
      if (err?.response?.status === 404) return null;
      throw err;
    }
  });
  return { ...data, status: data === null ? "notFound" : status, error, reload };
}

function Section({ title, children, ...rest }) {
  return (
    <section className="mt-6" {...rest}>
      <SectionLabel>{title}</SectionLabel>
      {children}
    </section>
  );
}

// The current best of each record kind: the best est. 1RM first, then the latest PR of every
// other kind, newest first (a PR always beats everything before it, so the latest is the best).
function currentBests(best, prsNewestFirst) {
  const seen = new Set(best ? ["e1rm"] : []);
  const out = [];
  for (const pr of prsNewestFirst) {
    if (seen.has(pr.kind)) continue;
    seen.add(pr.kind);
    out.push(pr);
  }
  return out;
}

const GROUP = "divide-y overflow-hidden rounded-xl border bg-card";

const ROW = "min-h-[48px] py-2.5";
const rowTitle = (label, value) => (
  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
    <span className="text-sm font-normal text-muted-foreground">{label}</span>
    <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{value}</span>
  </span>
);

// One other best (Heaviest, Most reps, Longest distance, ...): a Link Row to the workout it was set in.
// Its day is in the accessible name only (the workout shows it).
function BestRow({ pr, value }) {
  const label = PR_LABEL[pr.kind] || pr.kind;
  const day = formatShortDate(pr.workout_day);
  if (pr.workout_id == null) return <div className={`${ROW} px-4`}>{rowTitle(label, value)}</div>;
  return (
    <LinkRow
      to={`/workouts/${pr.workout_id}`}
      className={ROW}
      afterRound="focus-visible:after:ring-inset"
      aria-label={[`${label} ${value}`, day].filter(Boolean).join(", ")}
      title={rowTitle(label, value)}
    />
  );
}

export default function ExerciseDetailPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : null;
  const goBack = useBack("/");
  const unit = useWeightUnit();
  const { exerciseMap, loadExercises } = useExercises();
  const exercise = id != null ? exerciseMap?.[id] : null;
  const { status, error, records, sessions = [], reload } = useExerciseDetail(id);

  useEffect(() => {
    if (!exercise) loadExercises?.().catch(() => {});
  }, [exercise, loadExercises]);

  const cardio = exercise ? isCardio(exercise) : records?.series_unit === "km";
  const bodyweight = isBodyweight(exercise); // header: small share figure + "70% of body weight"
  const best = records?.best_e1rm || null; // All-time Est. 1RM
  // Current Est. 1RM: the headline and the base of the percentages (kept data from before it existed has only the best)
  const current = records?.current_e1rm || best;
  const allTime = allTimeLine(best, current, unit);
  const [e1rmOpen, setE1rmOpen] = useSheetState("stat:e1rm");
  // the Heaviest Lift's milestone ("1.5× body weight") lives in the sheet; same kept answer as the Best lifts card
  // only a strength lift has one: nothing is fetched for cardio, or before the kind is known
  const { data: bestLifts } = useKeptData("best-lifts", async () => getBestLifts(toDateKey()), { when: Boolean(exercise || records) && !cardio });
  const milestone = bestLifts?.lifts?.find((lift) => String(lift.exercise_id) === String(id))?.milestone || null;
  const [prsOpen, setPrsOpen] = useSheetState("stat:prs");
  // PR history can lie on top of the Est. 1RM sheet. Coming back to the page with both open, the lower one must be
  // there first: opened in the same pass, each would hide the other from screen readers.
  const [e1rmShown, setE1rmShown] = useState(false);
  const prs = [...(records?.prs || [])].reverse(); // newest first
  const series = records?.series || [];
  const bests = currentBests(best, prs);
  const empty = status === "ready" && sessions.length === 0 && series.length === 0 && prs.length === 0;

  // Cardio distances in the unit of the latest session with a distance (km if none).
  const distanceUnit = sessions.find((s) => s.distance != null && s.distance_unit)?.distance_unit || "km";

  const prValue = (pr, v) => formatPrValue(pr, v, unit);
  const headline = !cardio && Boolean(current); // the Current Est. 1RM row; opens the sheet whose last row opens the PR history
  const under = headline && e1rmOpen;
  useEffect(() => setE1rmShown(under), [under]);
  const currentValue = headline ? formatWeight(current.value, unit, current.unit || "lb") : "";
  const allTimeValue = allTime ? formatWeight(best.value, unit, best.unit || "lb") : "";

  const chart = cardio
    ? {
        data: series.map((p) => ({ ...p, value: convertDistance(p.value, records?.series_unit || "km", distanceUnit) })),
        label: "Distance",
        unit: distanceUnit,
        formatValue: (v) => `${formatDistance(v)} ${distanceUnit}`,
      }
    : {
        data: series.map((p) => ({ ...p, value: convertWeight(p.value, records?.series_unit || "lb", unit) })),
        label: "Est. 1RM",
        unit,
        formatValue: (v) => formatWeight(v, unit),
      };

  const sessionRows = linkSessionRows(
    cardio ? cardioRows(sessions, prs) : strengthRows(sessions.filter((s) => !isCardioEntry(s)), unit, exercise),
    sessions,
    { cardio },
  );
  const sessionMetrics = cardio ? cardioMetrics(sessions) : strengthMetrics(unit);

  const howTo = <HowToSection key={id} exercise={exercise} />;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title={exercise?.name || "Exercise"} subtitle={cardio ? "Cardio" : undefined} onBack={goBack} />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-10 pt-2">
        {bodyweight && (
          <div className="mt-2 flex items-center gap-3" data-testid="body-share-header">
            <BodyShareFigure share={exercise.body_weight_share} height={48} />
            <div className="min-w-0">
              <p className="text-sm font-medium tabular-nums">{exercise.body_weight_share}% of body weight</p>
              <p className="text-xs text-muted-foreground">Bodyweight exercise{shareCaption(exercise.body_weight_share) ? ` · ${shareCaption(exercise.body_weight_share)}` : ""}</p>
            </div>
          </div>
        )}
        {status === "ready" && !cardio && <NextTimeCard sessions={sessions} exercise={exercise} />}
        {/* How to waits for the data (no jump when it arrives); with no records it leads the page. */}
        {status !== "loading" && !(status === "ready" && !empty) && howTo}
        {(id == null || status === "notFound") && <p className="py-16 text-center text-sm text-muted-foreground">Exercise not found.</p>}

        {id != null && status === "loading" && (
          <div className="py-16 text-center text-sm text-muted-foreground" role="status">Loading…</div>
        )}

        {status === "error" && (
          <LoadError title="Couldn't load this exercise" error={error} onRetry={reload} className="py-16" />
        )}

        {empty && (
          <div className="py-16 text-center" data-testid="empty-state">
            <h2 className="text-lg font-semibold">No sessions yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Log this exercise in a workout to see your records and progress here.
            </p>
          </div>
        )}

        {status === "ready" && !empty && (best || bests.length > 0) && (
          <section className="mt-4" aria-label="Current bests">
            <SectionLabel>Current bests</SectionLabel>
            <div className="divide-y overflow-hidden rounded-xl border bg-card">
              {headline && (
                <div data-testid="current-best">
                  <LinkRow
                    onOpen={() => setE1rmOpen(true)}
                    afterRound="focus-visible:after:ring-inset"
                    aria-label={`Current Est. 1RM, ${currentValue}${allTime ? `, all-time ${allTimeValue}` : ""}`}
                    aria-haspopup="dialog"
                    title={(
                      // enlarged text: the all-time value goes under the headline instead of squeezing it
                      <span className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
                        <span className="min-w-0">
                          <span data-testid="best-e1rm" className="block whitespace-nowrap text-[min(2rem,9vw)] font-bold leading-tight tabular-nums">{currentValue}</span>
                          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Est. 1RM</span>
                        </span>
                        {allTime && (
                          <span className="text-right" data-testid="all-time-e1rm">
                            <span className="block whitespace-nowrap text-base font-semibold tabular-nums">{allTimeValue}</span>
                            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">All-time</span>
                          </span>
                        )}
                      </span>
                    )}
                  />
                </div>
              )}
              {headline && (
                <ul className="flex flex-wrap gap-x-1 gap-y-2 px-4 py-3 text-center tabular-nums" aria-label="Percentages of Current Est. 1RM" data-testid="percent-grid">
                  {compactPercents(current.value, unit).map((row) => (
                    <li key={row.percent} className="min-w-0 grow basis-[2.75rem]" data-testid="percent-row">
                      <span className="block text-xs text-muted-foreground">{row.percent}%</span>
                      <span className="block whitespace-nowrap text-sm font-semibold">{row.weight}</span>
                    </li>
                  ))}
                </ul>
              )}
              {bests.length > 0 && (
                <ul className="divide-y" aria-label="Other bests">
                  {bests.map((pr) => (
                    <li key={pr.kind} data-testid="current-best">
                      <BestRow pr={pr} value={prValue(pr, pr.value)} />
                    </li>
                  ))}
                </ul>
              )}
              {/* Without the headline (cardio, no eligible set) the PR history has its own row and sheet */}
              {!headline && prs.length > 0 && (
                <LinkRow
                  className={ROW}
                  onOpen={() => setPrsOpen(true)}
                  afterRound="focus-visible:after:ring-inset"
                  aria-label={`PR history, ${prs.length}`}
                  aria-haspopup="dialog"
                  title={rowTitle("PR history", prs.length)}
                />
              )}
            </div>
            {headline && (
              <StatDetailSheet
                open={e1rmOpen}
                onOpenChange={setE1rmOpen}
                {...currentE1rmStat(current, best, exercise, unit, prs, milestone, () => setPrsOpen(true))}
              />
            )}
            {/* The PR history sheet: from its row on the page, or on top of the Est. 1RM sheet from the row there */}
            {prs.length > 0 && <StatDetailSheet open={prsOpen && (!under || e1rmShown)} onOpenChange={setPrsOpen} {...prHistoryStat(prs, unit)} />}
          </section>
        )}

        {status === "ready" && !empty && (
          <>
            {!cardio && !best && (
              <p className="mt-4 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="no-e1rm">
                {isBodyweight(exercise) ? "No estimated 1RM yet: it needs a set of 1–12 reps." : "No estimated 1RM yet: it needs a weighted set of 1–12 reps."}
              </p>
            )}

            {chart.data.length > 0 && (cardio || best) && (
              <Section title={cardio ? "Distance per workout" : "Est. 1RM per workout"}>
                <ProgressChart {...chart} reference={cardio ? undefined : e1rmReference(records, unit)} />
              </Section>
            )}

            <Section title="Recent sessions">
              <div className={GROUP}>
                <SessionHistory compact linkRows label="Recent sessions" limit={6} rows={sessionRows} metrics={sessionMetrics}
                  oneLine={!cardio} markBest={!cardio}
                  valueHeader={sessionRows.some((row) => row.valueLabel) ? `Est. 1RM (${unit})` : undefined} />
              </div>
            </Section>
          </>
        )}

        {status === "ready" && !empty && howTo}
      </main>
    </div>
  );
}

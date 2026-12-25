// Exercise detail page (/exercises/:id): the user's records of one exercise from the records
// endpoint (best est. 1RM, PR events, per-workout chart series; weights in lb, distances in km)
// plus recent sessions from the history endpoint. The lift verdict comes first (h1, from the best set of each
// session), with the "Best set per session" chart as its evidence; Est. 1RM and percentages, the PR history and
// How to do it are sheets opened from the More card. How to leads the page while there is nothing logged.
// Everything in the Weight Unit.
// Back returns to the previous screen (an in-progress workout draft persists on its own).
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ProgressChart } from "./ProgressChart";
import { SectionLabel } from "../ui/section-label";
import { SessionHistory } from "../ui/session-history";
import { cardioMetrics, cardioRows, strengthMetrics, strengthRows } from "../../utils/sessionHistory";
import { getBestLifts, getExerciseHistory, getExerciseRecords } from "../../api";
import { useExercises } from "../../contexts/ExerciseContext";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useKeptData } from "../../hooks/useKeptData";
import { exerciseKey } from "../../utils/keptWorkouts";
import { TopBar } from "../ui/top-bar";
import { formatWeight } from "../../utils/weight";
import { formatDistance, isCardio, isCardioEntry } from "../../utils/cardio";
import { convertDistance } from "../../utils/finishSummary";
import { isBodyweight } from "../../utils/setLoad";
import { hasHowTo, HowToSection, HowToSheet } from "./HowTo";
import { NextTimeCard } from "./NextTimeCard";
import { BodyShareFigure } from "../ui/body-share-figure";
import { shareCaption } from "../../utils/bodyShare";
import { linkSessionRows } from "../../utils/exerciseDetail";
import { currentE1rmStat, prHistoryStat } from "../../utils/statDetail";
import { StatDetailSheet } from "../ui/stat-detail-sheet";
import { toDateKey } from "../../utils/bodyWeight";
import { DEFAULT_RANGE, pointsInRange, usableRange } from "../../utils/chartRange";
import { bestSetChart, liftVerdict, sessionBestSet } from "../../utils/liftVerdict";
import { allLiftsLabel, areaOfExercise } from "../../utils/areaVerdict";
import { LoadError } from "../ui/load-error";
import { LinkRow } from "../ui/link-card";
import { useBack, useScreenState, useSheetState } from "../../contexts/NavigationContext";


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

const GROUP = "divide-y overflow-hidden rounded-xl border bg-card";

const ROW = "min-h-[48px] py-2.5";
// A row of the More card: what it opens, with its quiet fact (value or count) before the chevron
const moreTitle = (label, value) => (
  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
    <span className="text-sm font-medium">{label}</span>
    <span className="whitespace-nowrap text-sm font-normal tabular-nums text-muted-foreground">{value}</span>
  </span>
);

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
  const areaGroup = areaOfExercise(exercise); // More card: back to the lifts of its area
  const bodyweight = isBodyweight(exercise); // header: small share figure + "70% of body weight"
  const best = records?.best_e1rm || null; // All-time Est. 1RM
  // Current Est. 1RM: the headline and the base of the percentages (kept data from before it existed has only the best)
  const current = records?.current_e1rm || best;
  const [e1rmOpen, setE1rmOpen] = useSheetState("stat:e1rm");
  // the Heaviest Lift's milestone ("1.5× body weight") lives in the sheet; same kept answer as the Best lifts card
  // only a strength lift has one: nothing is fetched for cardio, or before the kind is known
  const { data: bestLifts } = useKeptData("best-lifts", async () => getBestLifts(toDateKey()), { when: Boolean(exercise || records) && !cardio });
  const milestone = bestLifts?.lifts?.find((lift) => String(lift.exercise_id) === String(id))?.milestone || null;
  const [prsOpen, setPrsOpen] = useSheetState("stat:prs");
  const [howToOpen, setHowToOpen] = useSheetState("how-to");
  // PR history can lie on top of the Est. 1RM sheet. Coming back to the page with both open, the lower one must be
  // there first: opened in the same pass, each would hide the other from screen readers.
  const [e1rmShown, setE1rmShown] = useState(false);
  const prs = [...(records?.prs || [])].reverse(); // newest first
  const series = records?.series || [];
  // the chart's range lives here: the verdict above the chart speaks about the same time window
  const [range, setRange] = useScreenState("chart-range", DEFAULT_RANGE);
  const empty = status === "ready" && sessions.length === 0 && series.length === 0 && prs.length === 0;

  // Cardio distances in the unit of the latest session with a distance (km if none).
  const distanceUnit = sessions.find((s) => s.distance != null && s.distance_unit)?.distance_unit || "km";

  const headline = !cardio && Boolean(current); // the Current Est. 1RM row; opens the sheet whose last row opens the PR history
  const under = headline && e1rmOpen;
  useEffect(() => setE1rmShown(under), [under]);
  const currentValue = headline ? formatWeight(current.value, unit, current.unit || "lb") : "";

  const cardioChart = cardio
    ? {
        data: series.filter((p) => p.value != null).map((p) => ({ ...p, value: convertDistance(p.value, records?.series_unit || "km", distanceUnit) })),
        label: "Distance",
        unit: distanceUnit,
        formatValue: (v) => `${formatDistance(v)} ${distanceUnit}`,
      }
    : null;

  // Verdict: first vs latest best set in the range that is shown (oldest first): the wanted one, or the wider one
  // the chart falls back to when the wanted one has no session. Kept answers from before the series
  // carried the set fall back to the recent sessions.
  const verdictPoints = cardio
    ? series.map((p) => ({ x: p.workout_day, distance: p.value }))
    : series.length > 0 && series.every((p) => p.set)
      ? series.map((p) => ({ x: p.workout_day, reps: p.set.reps, weight: p.set.weight_lb, load: p.set.load_lb }))
      : sessions.filter((s) => !isCardioEntry(s)).map((s) => sessionBestSet(s, exercise)).filter(Boolean).reverse();
  const today = toDateKey();
  const shownPoints = pointsInRange(verdictPoints, usableRange(verdictPoints, range, today), today);
  const verdict = status === "ready" && !empty
    ? liftVerdict(shownPoints, {
        kind: cardio ? "cardio" : bodyweight ? "bodyweight" : "strength",
        unit, distanceUnit, lastDay: verdictPoints[verdictPoints.length - 1]?.x, today,
      })
    : null;
  // Strength chart: real sets, the best one of each session (kept in step with the range the chart can show)
  const chart = cardioChart || bestSetChart(verdictPoints, shownPoints, { bodyweight, unit });

  const sessionRows = linkSessionRows(
    cardio ? cardioRows(sessions, prs) : strengthRows(sessions.filter((s) => !isCardioEntry(s)), unit, exercise, { e1rmColumn: false }),
    sessions,
    { cardio },
  );
  const sessionMetrics = cardio ? cardioMetrics(sessions) : strengthMetrics(unit);

  const howTo = <HowToSection key={id} exercise={exercise} />;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title={exercise?.name || "Exercise"} titleAs={verdict ? "p" : undefined} subtitle={cardio ? "Cardio" : undefined} onBack={goBack} />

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

        {status === "ready" && !empty && (
          <>
            {verdict && (
              <div className="mt-4" data-testid="lift-verdict">
                <h1 className="text-2xl font-semibold tracking-tight">{verdict.title}</h1>
                {verdict.subline && <p className="mt-1 text-sm tabular-nums text-muted-foreground">{verdict.subline}</p>}
              </div>
            )}

            {!cardio && !best && (
              <p className="mt-4 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="no-e1rm">
                {isBodyweight(exercise) ? "No estimated 1RM yet: it needs a set of 1–12 reps." : "No estimated 1RM yet: it needs a weighted set of 1–12 reps."}
              </p>
            )}

            {chart.data.length > 0 && (
              <Section title={cardio ? "Distance per workout" : "Best set per session"}>
                <ProgressChart {...chart} range={range} onRangeChange={setRange} today={today} />
              </Section>
            )}

            {!cardio && <NextTimeCard sessions={sessions} exercise={exercise} />}

            <Section title="Recent sessions">
              <div className={GROUP}>
                <SessionHistory compact linkRows label="Recent sessions" limit={6} rows={sessionRows} metrics={sessionMetrics}
                  oneLine={!cardio} markBest={!cardio} />
              </div>
            </Section>

            {/* What the page no longer shows itself: the Est. 1RM with its percentages and the PR history (every kind of best) in
                their sheets, How to in a sheet of its own */}
            {(headline || prs.length > 0 || hasHowTo(exercise) || areaGroup) && (
              <section className="mt-4" aria-label="More">
                <SectionLabel>More</SectionLabel>
                <div className={GROUP}>
                  {headline && (
                    <LinkRow
                      className={ROW}
                      onOpen={() => setE1rmOpen(true)}
                      afterRound="focus-visible:after:ring-inset"
                      aria-label={`Est. 1RM and percentages, ${currentValue}`}
                      aria-haspopup="dialog"
                      title={moreTitle("Est. 1RM and percentages", <span data-testid="best-e1rm">{currentValue}</span>)}
                    />
                  )}
                  {prs.length > 0 && (
                    <LinkRow
                      className={ROW}
                      onOpen={() => setPrsOpen(true)}
                      afterRound="focus-visible:after:ring-inset"
                      aria-label={`PR history, ${prs.length}`}
                      aria-haspopup="dialog"
                      title={moreTitle("PR history", prs.length)}
                    />
                  )}
                  {hasHowTo(exercise) && (
                    <LinkRow
                      className={ROW}
                      onOpen={() => setHowToOpen(true)}
                      afterRound="focus-visible:after:ring-inset"
                      aria-label="How to do it"
                      aria-haspopup="dialog"
                      title={moreTitle("How to do it")}
                    />
                  )}
                  {areaGroup && (
                    <LinkRow
                      className={ROW}
                      to={`/areas/${areaGroup}`}
                      afterRound="focus-visible:after:ring-inset"
                      title={moreTitle(allLiftsLabel(areaGroup))}
                    />
                  )}
                </div>
                <HowToSheet key={id} exercise={exercise} open={howToOpen} onOpenChange={setHowToOpen} />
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
          </>
        )}
      </main>
    </div>
  );
}

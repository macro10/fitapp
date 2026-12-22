// Exercise detail page (/exercises/:id): the user's records of one exercise from the records
// endpoint (best est. 1RM, PR events, per-workout chart series; weights in lb, distances in km)
// plus recent sessions from the history endpoint. Current bests first (Current Est. 1RM, the other kinds as
// tiles side by side, % row, PR history behind its toggle), then the chart, recent sessions and How to
// (which leads the page while there is nothing logged). Everything in the Weight Unit.
// Back returns to the previous screen (an in-progress workout draft persists on its own).
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { PrRow, prRowProps } from "../ui/pr-row";
import { e1rmReference, ProgressChart } from "./ProgressChart";
import { SectionLabel } from "../ui/section-label";
import { ShowAllList } from "../ui/show-all-list";
import { SessionHistory } from "../ui/session-history";
import { cardioMetrics, cardioRows, strengthMetrics, strengthRows } from "../../utils/sessionHistory";
import { getExerciseHistory, getExerciseRecords } from "../../api";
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
import { allTimeLine, compactPercents, currentE1rmNote, formatPrValue, linkSessionRows, PR_LABEL } from "../../utils/exerciseDetail";
import { currentE1rmStat } from "../../utils/statDetail";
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

// One other best (Heaviest, Most reps, Longest distance, ...): a Link tile to the workout it was set in.
// The number never breaks mid-value: with enlarged text the tiles go under each other and the sizes stop at the screen width (vw).
function BestTile({ pr, value }) {
  const label = PR_LABEL[pr.kind] || pr.kind;
  const day = formatShortDate(pr.workout_day);
  const number = <span className="whitespace-nowrap text-[min(1.25rem,8vw)] font-bold leading-tight tabular-nums">{value}</span>;
  const notes = (
    <>
      <p className="mt-0.5 text-[min(0.75rem,5.5vw)] text-muted-foreground">{label}</p>
      {day && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{day}</p>}
    </>
  );
  if (pr.workout_id == null) return <div className="h-full rounded-lg border px-3 py-2">{number}{notes}</div>;
  return (
    <LinkRow
      to={`/workouts/${pr.workout_id}`}
      className="h-full gap-2 rounded-lg border px-3 py-2"
      afterRound="after:rounded-lg"
      aria-label={[`${label} ${value}`, day].filter(Boolean).join(", ")}
      title={number}
    >
      {notes}
    </LinkRow>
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
  const prs = [...(records?.prs || [])].reverse(); // newest first
  const series = records?.series || [];
  const bests = currentBests(best, prs);
  const empty = status === "ready" && sessions.length === 0 && series.length === 0 && prs.length === 0;

  // Cardio distances in the unit of the latest session with a distance (km if none).
  const distanceUnit = sessions.find((s) => s.distance != null && s.distance_unit)?.distance_unit || "km";

  const prValue = (pr, v) => formatPrValue(pr, v, unit);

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
    cardio ? cardioRows(sessions, prs) : strengthRows(sessions.filter((s) => !isCardioEntry(s)), unit, exercise, prs),
    sessions,
    { series, seriesUnit: records?.series_unit || "lb", unit, cardio },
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
            <div className="rounded-xl border bg-card">
              {!cardio && current && (
                <div data-testid="current-best">
                <LinkRow
                  className="rounded-t-xl"
                  afterRound="after:rounded-t-xl"
                  onOpen={() => setE1rmOpen(true)}
                  aria-label={`Current Est. 1RM, ${formatWeight(current.value, unit, current.unit || "lb")}`}
                  aria-haspopup="dialog"
                  title={<span data-testid="best-e1rm" className="whitespace-nowrap text-[min(1.875rem,9vw)] font-bold leading-tight tabular-nums">{formatWeight(current.value, unit, current.unit || "lb")}</span>}
                >
                  <p className="mt-0.5 text-xs text-muted-foreground">Current Est. 1RM{best && !allTime ? " · All-time best" : ""}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{currentE1rmNote(current, exercise, unit)}</p>
                  {allTime && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums" data-testid="all-time-e1rm">{allTime}</p>}
                </LinkRow>
                </div>
              )}
              {bests.length > 0 && (
                <ul className={`grid grid-cols-[repeat(auto-fill,minmax(min(7rem,100%),1fr))] gap-2 px-4 pb-3 ${!cardio && current ? "" : "pt-3"}`} aria-label="Other bests">
                  {bests.map((pr) => (
                    <li key={pr.kind} data-testid="current-best" className="min-w-0">
                      <BestTile pr={pr} value={prValue(pr, pr.value)} />
                    </li>
                  ))}
                </ul>
              )}
              {!cardio && current && (
                <div className="border-t px-4 py-3">
                  <p className="text-xs text-muted-foreground">Percentages of Est. 1RM ({unit})</p>
                  <ul className="mt-1 flex flex-wrap gap-x-1 gap-y-2 text-center tabular-nums" aria-label="Percentages of Current Est. 1RM" data-testid="percent-grid">
                    {compactPercents(current.value, unit).map((row) => (
                      <li key={row.percent} className="min-w-0 grow basis-[2.75rem]" data-testid="percent-row">
                        <span className="block text-xs text-muted-foreground">{row.percent}%</span>
                        <span className="block whitespace-nowrap text-sm font-semibold">{row.weight}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {prs.length > 0 && (
              <ShowAllList
                name="records"
                limit={0}
                labels={{ more: `PR history (${prs.length})`, fewer: "Hide PR history" }}
                aria-label="PR history"
                className={`${GROUP} mt-2`}
                items={prs}
                getKey={(pr) => `${pr.workout_id}-${pr.kind}`}
                renderItem={(pr) => (
                  <LinkRow
                    to={`/workouts/${pr.workout_id}`}
                    afterRound="focus-visible:after:ring-inset"
                    linkClassName="font-normal"
                    title={<PrRow data-testid="pr-row" mark wrap sub={formatShortDate(pr.workout_day)} {...prRowProps(pr, unit)} />}
                  />
                )}
              />
            )}
            {!cardio && current && (
              <StatDetailSheet open={e1rmOpen} onOpenChange={setE1rmOpen} {...currentE1rmStat(current, best, exercise, unit)} />
            )}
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
                <SessionHistory compact linkRows label="Recent sessions" limit={6} rows={sessionRows} metrics={sessionMetrics} />
              </div>
            </Section>
          </>
        )}

        {status === "ready" && !empty && howTo}
      </main>
    </div>
  );
}

// Exercise detail page (/exercises/:id): the user's records of one exercise from the records
// endpoint (best est. 1RM, PR events, per-workout chart series; weights in lb, distances in km)
// plus recent sessions from the history endpoint. Current best per record kind first, then How to,
// chart, % grid (strength), one PR timeline and date-grouped sessions (both behind Show all). Everything in the Weight Unit.
// Back returns to the previous screen (an in-progress workout draft persists on its own).
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { PrRow, prRowProps } from "../ui/pr-row";
import { TrendChart } from "../ui/trend-chart";
import { SectionLabel } from "../ui/section-label";
import { Stat } from "../ui/stat";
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
import { BodyShareFigure } from "../ui/body-share-figure";
import { shareCaption } from "../../utils/bodyShare";
import { allTimeLine, compactPercents, currentE1rmNote, formatPrValue, PR_LABEL } from "../../utils/exerciseDetail";
import { currentE1rmStat } from "../../utils/statDetail";
import { StatDetailSheet } from "../ui/stat-detail-sheet";
import { toDateKey } from "../../utils/bodyWeight";
import { LoadError } from "../ui/load-error";
import { LinkRow, pressClass, SurfaceLink } from "../ui/link-card";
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

function ProgressChart({ data, label, unit, formatValue }) {
  return <TrendChart data={data.map((p) => ({ x: p.workout_day, value: p.value }))} label={label} unit={unit} formatValue={formatValue} />;
}

// A record (current best or PR row) opens the workout it was set in (tappable 03). The link is its own box over
// the whole tile (absolute inset-0 z-10), so a tap anywhere on the tile, and the atlas's click, hits it.
function BestLink({ workoutId, label, className = "", children }) {
  if (workoutId == null) return <div className={className}>{children}</div>;
  return (
    <div className={`relative rounded-lg ${pressClass} ${className}`}>
      {children}
      <SurfaceLink to={`/workouts/${workoutId}`} aria-label={label} className="absolute inset-0 z-10 rounded-lg after:rounded-lg" />
    </div>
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

  const sessionRows = cardio ? cardioRows(sessions, prs) : strengthRows(sessions.filter((s) => !isCardioEntry(s)), unit, exercise, prs);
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
            <div className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-xl border bg-card px-4 py-4">
              {!cardio && current && (
                <div className="col-span-2 -mx-4 -mt-4" data-testid="current-best">
                <LinkRow
                  className="rounded-t-xl"
                  afterRound="after:rounded-t-xl"
                  onOpen={() => setE1rmOpen(true)}
                  aria-label={`Current Est. 1RM, ${formatWeight(current.value, unit, current.unit || "lb")}`}
                  aria-haspopup="dialog"
                  title={<span data-testid="best-e1rm" className="text-3xl font-bold leading-tight tabular-nums">{formatWeight(current.value, unit, current.unit || "lb")}</span>}
                >
                  <p className="mt-0.5 text-xs text-muted-foreground">Current Est. 1RM{best && !allTime ? " · All-time best" : ""}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{currentE1rmNote(current, exercise, unit)}</p>
                  {allTime && <p className="mt-0.5 text-xs text-muted-foreground tabular-nums" data-testid="all-time-e1rm">{allTime}</p>}
                </LinkRow>
                </div>
              )}
              {bests.map((pr) => (
                <BestLink key={pr.kind} workoutId={pr.workout_id} label={`${PR_LABEL[pr.kind] || pr.kind}, ${formatShortDate(pr.workout_day)}`}>
                <Stat
                  data-testid="current-best"
                  value={prValue(pr, pr.value)}
                  label={PR_LABEL[pr.kind] || pr.kind}
                  note={formatShortDate(pr.workout_day)}
                />
                </BestLink>
              ))}
              {!cardio && current && (
                <div className="col-span-2 border-t pt-3">
                  <p className="text-xs text-muted-foreground">Percentages of Est. 1RM ({unit})</p>
                  <ul className="mt-1 grid grid-cols-5 gap-1 text-center tabular-nums" aria-label="Percentages of Current Est. 1RM" data-testid="percent-grid">
                    {compactPercents(current.value, unit).map((row) => (
                      <li key={row.percent} className="min-w-0" data-testid="percent-row">
                        <span className="block text-xs text-muted-foreground">{row.percent}%</span>
                        <span className="block break-words text-sm font-semibold">{row.weight}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {!cardio && current && (
              <StatDetailSheet open={e1rmOpen} onOpenChange={setE1rmOpen} {...currentE1rmStat(current, best, exercise, unit)} />
            )}
          </section>
        )}

        {status === "ready" && !empty && howTo}

        {status === "ready" && !empty && (
          <>
            {!cardio && !best && (
              <p className="mt-4 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="no-e1rm">
                {isBodyweight(exercise) ? "No estimated 1RM yet: it needs a set of 1–12 reps." : "No estimated 1RM yet: it needs a weighted set of 1–12 reps."}
              </p>
            )}

            {chart.data.length > 0 && (cardio || best) && (
              <Section title={cardio ? "Distance per workout" : "Est. 1RM per workout"}>
                <ProgressChart {...chart} />
              </Section>
            )}

            {(cardio || best || prs.length > 0) && (
              <Section title="Personal records">
                {prs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No PRs yet. Beat your best to set one.</p>
                ) : (
                  <ShowAllList
                    name="records"
                    aria-label="Personal records"
                    className={GROUP}
                    items={prs}
                    getKey={(pr) => `${pr.workout_id}-${pr.kind}`}
                    renderItem={(pr) => (
                      <BestLink workoutId={pr.workout_id} label={`${PR_LABEL[pr.kind] || pr.kind} PR, ${formatShortDate(pr.workout_day)}`}>
                        <PrRow
                          data-testid="pr-row"
                          mark
                          sub={formatShortDate(pr.workout_day)}
                          className="px-4 py-2.5"
                          {...prRowProps(pr, unit)}
                        />
                      </BestLink>
                    )}
                  />
                )}
              </Section>
            )}

            <Section title="Recent sessions">
              <div className={`${GROUP} px-4`}>
                <SessionHistory compact label="Recent sessions" limit={6} rows={sessionRows} metrics={sessionMetrics} />
              </div>
            </Section>
          </>
        )}
      </main>
    </div>
  );
}

// Exercise detail page (/exercises/:id): the user's records of one exercise from the records
// endpoint (best est. 1RM, PR events, per-workout chart series; weights in lb, distances in km)
// plus recent sessions from the history endpoint. Current best per record kind first, then How to,
// chart, % grid (strength), one PR timeline and date-grouped sessions (both behind Show all). Everything in the Weight Unit.
// Back returns to the previous screen (an in-progress workout draft persists on its own).
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Trophy } from "lucide-react";
import { SectionLabel } from "../ui/section-label";
import { Stat } from "../ui/stat";
import { ShowAllList } from "../ui/show-all-list";
import { getExerciseHistory, getExerciseRecords } from "../../api";
import { useExercises } from "../../contexts/ExerciseContext";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { useKeptData } from "../../hooks/useKeptData";
import useGoBack from "../../hooks/useGoBack";
import { exerciseKey } from "../../utils/keptWorkouts";
import { TopBar } from "../ui/top-bar";
import { Button } from "../ui/button";
import { formatShortDate } from "../../utils/formatDate";
import { convertWeight, formatWeight, formatWeightNumber } from "../../utils/weight";
import { formatCardioLine, formatDistance, isCardio, isCardioEntry } from "../../utils/cardio";
import { convertDistance } from "../../utils/finishSummary";
import { isBodyweight } from "../../utils/setLoad";
import { HowToSection } from "./HowTo";
import { BodyShareFigure } from "../ui/body-share-figure";
import { shareCaption } from "../../utils/bodyShare";
import { formatBestSet, formatPrValue, formatSessionSets, PR_LABEL, percentTable } from "../../utils/exerciseDetail";


// Records + recent sessions of exercise `id`; `reload` refetches both.
function useExerciseDetail(id) {
  const { data, status, reload } = useKeptData(exerciseKey(id), async () => {
    if (id == null) return null;
    try {
      const [records, sessions] = await Promise.all([getExerciseRecords(id), getExerciseHistory(id)]);
      return { records: records || {}, sessions: Array.isArray(sessions) ? sessions : [] };
    } catch (err) {
      if (err?.response?.status === 404) return null;
      throw err;
    }
  });
  return { ...data, status: data === null ? "notFound" : status, reload };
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

// Sessions grouped by their workout day, in the order given (newest first).
function groupByDay(sessions) {
  const groups = [];
  for (const s of sessions) {
    const last = groups[groups.length - 1];
    if (last && last.day === s.workout_day) last.sessions.push(s);
    else groups.push({ day: s.workout_day, sessions: [s] });
  }
  return groups;
}

const GROUP = "divide-y overflow-hidden rounded-xl border bg-card";

function ProgressChart({ data, label, format }) {
  return (
    <div className="h-56 w-full rounded-xl border bg-card px-1 py-3" data-testid="progress-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="10 10" stroke="rgba(148, 163, 184, 0.25)" />
          <XAxis
            dataKey="workout_day"
            tickFormatter={(d) => formatShortDate(d)}
            tick={{ fill: "#9CA3AF", fontSize: 12 }}
            interval="preserveStartEnd"
            minTickGap={28}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: "#9CA3AF", fontSize: 12 }}
            width={42}
            tickLine={false}
            domain={["auto", "auto"]}
            tickFormatter={(v) => format(v, false)}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "rgba(24, 24, 27, 0.95)",
              border: "1px solid rgba(148,163,184,0.2)",
              borderRadius: "8px",
              color: "#ffffff",
            }}
            labelFormatter={(d) => formatShortDate(d)}
            formatter={(v) => [format(v, true), label]}
          />
          <Line isAnimationActive={false} type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function ExerciseDetailPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : null;
  const goBack = useGoBack("/");
  const unit = useWeightUnit();
  const { exerciseMap, loadExercises } = useExercises();
  const exercise = id != null ? exerciseMap?.[id] : null;
  const { status, records, sessions = [], reload } = useExerciseDetail(id);

  useEffect(() => {
    if (!exercise) loadExercises?.().catch(() => {});
  }, [exercise, loadExercises]);

  const cardio = exercise ? isCardio(exercise) : records?.series_unit === "km";
  const bodyweight = isBodyweight(exercise); // header: small share figure + "70% of body weight"
  const best = records?.best_e1rm || null;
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
        format: (v, withUnit) => `${formatDistance(v)}${withUnit ? ` ${distanceUnit}` : ""}`,
      }
    : {
        data: series.map((p) => ({ ...p, value: convertWeight(p.value, records?.series_unit || "lb", unit) })),
        label: "Est. 1RM",
        format: (v, withUnit) => (withUnit ? formatWeight(v, unit) : formatWeightNumber(v, unit)),
      };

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
          <div className="py-16 text-center">
            <h2 className="text-lg font-semibold">Couldn’t load this exercise</h2>
            <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
            <Button className="mt-6 h-11 rounded-xl" onClick={reload}>Retry</Button>
          </div>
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
              {!cardio && best && (
                <Stat
                  className="col-span-2"
                  size="lg"
                  data-testid="current-best"
                  valueProps={{ "data-testid": "best-e1rm" }}
                  value={formatWeight(best.value, unit, best.unit || "lb")}
                  label="Est. 1RM"
                  note={`${formatBestSet(best.set, exercise, unit)}${formatShortDate(best.workout_day) ? ` · ${formatShortDate(best.workout_day)}` : ""}`}
                />
              )}
              {bests.map((pr) => (
                <Stat
                  key={pr.kind}
                  data-testid="current-best"
                  value={prValue(pr, pr.value)}
                  label={PR_LABEL[pr.kind] || pr.kind}
                  note={formatShortDate(pr.workout_day)}
                />
              ))}
            </div>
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
              <Section title={cardio ? `Distance per workout (${distanceUnit})` : `Est. 1RM per workout (${unit})`}>
                <ProgressChart {...chart} />
              </Section>
            )}

            {!cardio && best && (
              <Section title="Percentages of est. 1RM" aria-label="Percentage table">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-testid="percent-grid">
                  {percentTable(best.value, unit).map((row) => (
                    <div key={row.percent} className="rounded-lg border bg-card px-2 py-1.5 text-center tabular-nums" data-testid="percent-row">
                      <p className="text-xs text-muted-foreground">{row.percent}%</p>
                      <p className="break-words text-sm font-semibold">{formatWeight(row.weight, unit)}</p>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {(cardio || best || prs.length > 0) && (
              <Section title="Personal records">
                {prs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No PRs yet. Beat your best to set one.</p>
                ) : (
                  <ShowAllList
                    aria-label="Personal records"
                    className={GROUP}
                    items={prs}
                    getKey={(pr) => `${pr.workout_id}-${pr.kind}`}
                    renderItem={(pr) => (
                      <div data-testid="pr-row" className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-2.5">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-sm font-medium">
                            <Trophy className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                            {PR_LABEL[pr.kind] || pr.kind}
                          </span>
                          <span className="block text-xs text-muted-foreground">{formatShortDate(pr.workout_day)}</span>
                        </span>
                        <span className="text-sm tabular-nums">
                          <span className="font-semibold">{prValue(pr, pr.value)}</span>
                          <span className="text-muted-foreground"> · prev {prValue(pr, pr.previous_best)}</span>
                        </span>
                      </div>
                    )}
                  />
                )}
              </Section>
            )}

            <Section title="Recent sessions">
              <ShowAllList
                aria-label="Recent sessions"
                className={GROUP}
                limit={6}
                items={groupByDay(sessions)}
                getKey={(g) => g.day}
                renderItem={(g) => (
                  <div data-testid="session-day" className="flex gap-3 px-4 py-2.5">
                    <span className="w-14 shrink-0 pt-0.5 text-xs text-muted-foreground">{formatShortDate(g.day)}</span>
                    <div className="min-w-0 flex-1">
                      {g.sessions.map((s) => (
                        <p key={s.id} data-testid="session-row" className="break-words text-sm tabular-nums">
                          {isCardioEntry(s) ? formatCardioLine(s) : formatSessionSets(s, unit, exercise)}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              />
            </Section>
          </>
        )}
      </main>
    </div>
  );
}

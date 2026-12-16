// Exercise detail page (/exercises/:id): the user's records of one exercise from the records
// endpoint (best est. 1RM, PR events, per-workout chart series; weights in lb, distances in km)
// plus recent sessions from the history endpoint. Strength: headline, % table, est. 1RM chart,
// PR list, sessions. Cardio: PR list, distance chart, sessions. Everything in the Weight Unit.
// Back returns to the previous screen (an in-progress workout draft persists on its own).
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Trophy } from "lucide-react";
import { getExerciseHistory, getExerciseRecords } from "../../api";
import { useExercises } from "../../contexts/ExerciseContext";
import { useWeightUnit } from "../../contexts/PreferencesContext";
import { TopBar } from "../ui/top-bar";
import { Button } from "../ui/button";
import { formatShortDate } from "../../utils/formatDate";
import { convertWeight, formatWeight, formatWeightNumber } from "../../utils/weight";
import { formatCardioLine, formatDistance, isCardio, isCardioEntry } from "../../utils/cardio";
import { convertDistance } from "../../utils/finishSummary";
import { isBodyweight } from "../../utils/setLoad";
import { BodyShareFigure } from "../ui/body-share-figure";
import { shareCaption } from "../../utils/bodyShare";
import { formatBestSet, formatPrValue, formatSessionSets, PR_LABEL, percentTable } from "../../utils/exerciseDetail";


// Records + recent sessions of exercise `id`, keyed by id; `reload` refetches both.
function useExerciseDetail(id) {
  const [state, setState] = useState({ key: null, records: null, sessions: [], error: false });
  const [attempt, setAttempt] = useState(0);
  const key = `${id}:${attempt}`;
  useEffect(() => {
    if (id == null) return undefined;
    let alive = true;
    Promise.all([getExerciseRecords(id), getExerciseHistory(id)])
      .then(([records, sessions]) => {
        if (alive) setState({ key, records: records || {}, sessions: Array.isArray(sessions) ? sessions : [], error: false });
      })
      .catch((err) => {
        if (alive) setState({ key, records: null, sessions: [], error: err?.response?.status === 404 ? "notFound" : true });
      });
    return () => { alive = false; };
  }, [id, key]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  if (state.key !== key) return { status: "loading", reload };
  if (state.error === "notFound") return { status: "notFound", reload };
  if (state.error) return { status: "error", reload };
  return { status: "ready", records: state.records, sessions: state.sessions, reload };
}

function Section({ title, children, ...rest }) {
  return (
    <section className="mt-6" {...rest}>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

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
          <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function ExerciseDetailPage() {
  const { id: idParam } = useParams();
  const id = /^\d+$/.test(idParam || "") ? Number(idParam) : null;
  const navigate = useNavigate();
  const location = useLocation();
  const unit = useWeightUnit();
  const { exerciseMap, loadExercises } = useExercises();
  const exercise = id != null ? exerciseMap?.[id] : null;
  const { status, records, sessions = [], reload } = useExerciseDetail(id);

  useEffect(() => {
    if (!exercise) loadExercises?.().catch(() => {});
  }, [exercise, loadExercises]);

  // Opened in-app → back to where we came from; deep link → Home.
  const back = () => (location.key !== "default" ? navigate(-1) : navigate("/"));

  const cardio = exercise ? isCardio(exercise) : records?.series_unit === "km";
  const bodyweight = isBodyweight(exercise); // header: small share figure + "70% of body weight"
  const best = records?.best_e1rm || null;
  const prs = [...(records?.prs || [])].reverse(); // newest first
  const series = records?.series || [];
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

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <TopBar title={exercise?.name || "Exercise"} subtitle={cardio ? "Cardio" : undefined} onBack={back} />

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

        {status === "ready" && !empty && (
          <>
            {!cardio && best && (
              <section className="mt-4 rounded-xl border bg-card px-4 py-4" aria-label="Best estimated 1RM">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Best est. 1RM</p>
                <p className="mt-1 text-3xl font-bold tabular-nums" data-testid="best-e1rm">
                  {formatWeight(best.value, unit, best.unit || "lb")}
                </p>
                <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                  {formatBestSet(best.set, exercise, unit)}
                  {formatShortDate(best.workout_day) ? ` · ${formatShortDate(best.workout_day)}` : ""}
                </p>
              </section>
            )}

            {!cardio && best && (
              <Section title="Percentages" aria-label="Percentage table">
                <table className="w-full overflow-hidden rounded-xl border bg-card text-sm tabular-nums">
                  <tbody>
                    {percentTable(best.value, unit).map((row) => (
                      <tr key={row.percent} className="border-b last:border-b-0" data-testid="percent-row">
                        <td className="px-4 py-2 text-muted-foreground">{row.percent}%</td>
                        <td className="px-4 py-2 text-right font-medium">{formatWeight(row.weight, unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>
            )}

            {chart.data.length > 0 && (cardio || best) && (
              <Section title={cardio ? "Distance per workout" : "Est. 1RM per workout"}>
                <ProgressChart {...chart} />
              </Section>
            )}

            {!cardio && !best && (
              <p className="mt-4 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="no-e1rm">
                {isBodyweight(exercise) ? "No estimated 1RM yet: it needs a set of 1–12 reps." : "No estimated 1RM yet: it needs a weighted set of 1–12 reps."}
              </p>
            )}

            {(cardio || best || prs.length > 0) && (
            <Section title="Personal records" aria-label="Personal records">
              {prs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No PRs yet. Beat your best to set one.</p>
              ) : (
                <ul className="space-y-2">
                  {prs.map((pr) => (
                    <li
                      key={`${pr.workout_id}-${pr.kind}`}
                      data-testid="pr-row"
                      className="flex items-baseline justify-between gap-3 rounded-xl border bg-card px-4 py-3"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <Trophy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          {PR_LABEL[pr.kind] || pr.kind}
                        </span>
                        <span className="block text-xs text-muted-foreground">{formatShortDate(pr.workout_day)}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums">
                        <span className="font-semibold">{prValue(pr, pr.value)}</span>
                        <span className="text-muted-foreground"> · prev {prValue(pr, pr.previous_best)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            )}

            <Section title="Recent sessions" aria-label="Recent sessions">
              <ul className="space-y-2">
                {sessions.map((s) => (
                  <li key={s.id} data-testid="session-row" className="rounded-xl border bg-card px-4 py-3">
                    <span className="block text-xs text-muted-foreground">{formatShortDate(s.workout_day)}</span>
                    <span className="block text-sm tabular-nums">
                      {isCardioEntry(s) ? formatCardioLine(s) : formatSessionSets(s, unit, exercise)}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          </>
        )}
      </main>
    </div>
  );
}

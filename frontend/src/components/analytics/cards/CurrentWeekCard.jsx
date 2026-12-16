// frontend/src/components/analytics/cards/CurrentWeekCard.jsx
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle } from "../../ui/card";
import { Dumbbell, TrendingUp, TrendingDown, CalendarDays } from "lucide-react";
import { subMonths, startOfISOWeek, endOfISOWeek } from "date-fns";
import { getWeeklyVolumeAnalytics } from "../../../api";
import { toDateKey } from "../../../utils/bodyWeight";
import { formatVolume } from "../../../utils/weight";
import { useWeightUnit } from "../../../contexts/PreferencesContext";

export default function CurrentWeekCard() {
  const unit = useWeightUnit();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    latest: 0,     // current week-to-date total
    workouts: 0,   // workouts so far this week
    avg: 0,        // avg vol/workout this week
    prevAvg: 0,    // last week's avg vol/workout
    prevTotal: 0,  // last week's total volume
  });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const startDate = toDateKey(subMonths(new Date(), 6));
        const endDate = toDateKey();
        const resp = await getWeeklyVolumeAnalytics(startDate, endDate);
        const arr = resp?.weekly_volumes || [];

        if (!arr.length) {
          if (!cancelled) setStats({ latest: 0, workouts: 0, avg: 0, prevAvg: 0, prevTotal: 0 });
          return;
        }

        const current = arr[arr.length - 1] || {};
        const latest = Number(current.totalVolume || 0);
        const avg = Number(current.avgVolumePerWorkout || 0);
        const workouts = current.workoutCount ?? (avg ? Math.round(latest / avg) : 0);

        const prev = arr[arr.length - 2] || {};
        const prevAvg = Number(prev.avgVolumePerWorkout || 0);
        const prevTotal = Number(prev.totalVolume || 0);

        if (!cancelled) {
          setStats({ latest, workouts, avg, prevAvg, prevTotal });
        }
      } catch {
        if (!cancelled) setStats({ latest: 0, workouts: 0, avg: 0, prevAvg: 0, prevTotal: 0 });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Styles
  const chipBase =
    "flex items-center justify-between gap-2 h-8 px-3 rounded-full text-xs font-medium ring-1 tabular-nums";

  const neutralChip = "bg-muted/20 text-foreground/70 ring-border/60";

  // Average vs last week. No workouts (or only cardio) yet: there is no average to show or compare
  const hasAvg = stats.avg > 0;
  const hasAvgDelta = hasAvg && stats.prevAvg > 0;
  const avgDeltaPct = hasAvgDelta
    ? Math.round(((stats.avg - stats.prevAvg) / stats.prevAvg) * 100)
    : 0;

  const avgPillClass = (() => {
    const prev = stats.prevAvg;
    if (!hasAvgDelta) return neutralChip;
    const pct = ((stats.avg - prev) / prev) * 100;
    if (pct > 0) return "bg-primary/15 text-primary ring-1 ring-primary/25";
    if (pct <= -20) return "bg-red-500/15 text-red-700 dark:text-red-300 ring-1 ring-red-400/25"; // worse by 20%+
    return "bg-yellow-500/10 text-yellow-800 dark:text-yellow-300 ring-yellow-400/20"; // within 0–20% lower (neutral)
  })();

  const AvgIcon = stats.avg > stats.prevAvg ? TrendingUp : TrendingDown;

  // Progress vs last completed week
  const progressPct = stats.prevTotal ? Math.min(999, Math.round((stats.latest / stats.prevTotal) * 100)) : 0;

  // Elapsed week (for “on‑track” marker)
  const weekStart = startOfISOWeek(new Date());
  const weekEnd = endOfISOWeek(new Date());
  const weekPct = Math.max(
    0,
    Math.min(
      100,
      Math.round(((Date.now() - weekStart.getTime()) / (weekEnd.getTime() - weekStart.getTime())) * 100)
    )
  );
  const markerLeftPct = Math.max(0, Math.min(weekPct, 100));
  const paceDelta = progressPct - weekPct;
  const paceLabel = paceDelta >= 5 ? "ahead" : paceDelta <= -5 ? "behind" : "on track";
  const paceClass =
    !stats.latest
      ? "text-muted-foreground"
      : paceDelta >= 5
      ? "text-primary"
      : paceDelta <= -5
      ? "text-red-700 dark:text-red-300"
      : "text-yellow-800 dark:text-yellow-300";

  const deltaChipClass =
  !hasAvgDelta
    ? neutralChip
    : avgDeltaPct > 0
    ? "bg-primary/15 text-primary ring-primary/25"
    : avgDeltaPct <= -20
    ? "bg-red-500/15 text-red-700 dark:text-red-300 ring-red-400/25"
    : "bg-yellow-500/10 text-yellow-800 dark:text-yellow-300 ring-yellow-400/20"; // neutral for small negatives (0..-20%)

  // formatting and clamped widths
  const formatNum = (n) => formatVolume(n, unit, { style: "full", compactFrom: 100000, digits: 1, locale: null });

  const clampedProgress = Math.max(0, Math.min(progressPct, 100));
  const clampedMarker = Math.max(0, Math.min(markerLeftPct, 100));

  return (
    <Card className="relative rounded-2xl border bg-card/60 ring-1 ring-border/50">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent"
        aria-hidden
      />
      <CardHeader className="pb-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-muted/10 p-2 rounded-md h-9 w-9 flex items-center justify-center">
              <CalendarDays className="h-5 w-5 text-foreground/70" />
            </div>
            <div>
              <CardTitle className="text-2xl">This Week</CardTitle>
              <p className="text-muted-foreground">Volume metrics</p>
            </div>
          </div>

          <div className="text-4xl md:text-5xl font-semibold leading-tight tabular-nums tracking-tight">
            {loading ? (
              <div className="h-8 w-28 rounded bg-muted/20 animate-pulse" />
            ) : (
              formatNum(stats.latest)
            )}
          </div>
        </div>

        {/* Progress vs last week */}
        <div className="mt-5 space-y-2 pt-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Progress vs last week</span>
            <div className="flex items-center gap-3">
              <span className={`tabular-nums ${paceClass}`}>
                {stats.prevTotal ? `${paceLabel} (${Math.abs(paceDelta)}%)` : "—"}
              </span>
              <span className="tabular-nums">{stats.prevTotal ? `${Math.min(progressPct, 999)}%` : "—"}</span>
            </div>
          </div>

          <div className="relative h-2.5 w-full rounded-full bg-muted/20 ring-1 ring-border/60 overflow-hidden" role="progressbar" aria-valuenow={clampedProgress} aria-valuemin={0} aria-valuemax={100}>
            {/* Fill with animation */}
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-primary/80 via-primary/70 to-primary/60 transition-all duration-700 ease-out"
              style={{ width: `${clampedProgress}%` }}
            />
            {/* Subtle diagonal stripes inside the fill */}
            <div
              className="absolute inset-y-0 left-0 pointer-events-none transition-all duration-700 ease-out"
              style={{ width: `${clampedProgress}%` }}
            >
              <div className="h-full bg-[linear-gradient(90deg,rgba(255,255,255,.08)_10%,transparent_10%)] bg-[length:8px_8px] mix-blend-overlay" />
            </div>
            {/* Progress thumb */}
            <div
              className="absolute -top-1.5 h-3 w-3 rounded-full bg-foreground/80 ring-2 ring-primary/60 shadow-sm transition-all duration-700 ease-out"
              style={{ left: `calc(${clampedProgress}% - 6px)` }}
              aria-label="Current week progress"
            />
            {/* On-track marker (elapsed week) */}
            <div
              className="absolute inset-y-0 w-0.5 bg-foreground/35"
              style={{ left: `calc(${clampedMarker}% - 1px)` }}
              aria-hidden
            />
          </div>
        </div>

        {/* Key metrics (explicitly labeled chips) */}
        <div className="mt-6 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Workouts */}
          <div className={`${chipBase} bg-muted/20 text-foreground/90 ring-border/60 transition-colors`}>
            <div className="flex items-center gap-1.5">
              <Dumbbell className="h-3.5 w-3.5 opacity-80" />
              <span className="opacity-90">Workouts</span>
            </div>
            {loading ? <div className="h-4 w-8 rounded bg-muted/20 animate-pulse" /> : <span>{stats.workouts}</span>}
          </div>

          {/* Avg per workout */}
          <div className={`${chipBase} ${avgPillClass} transition-colors`}>
            <div className="flex items-center gap-1.5">
              {hasAvgDelta && <AvgIcon className="h-3.5 w-3.5 opacity-80" aria-hidden />}
              <span>Average Workout</span>
            </div>
            {loading ? <div className="h-4 w-10 rounded bg-muted/20 animate-pulse" /> : <span>{hasAvg ? formatNum(Math.round(stats.avg)) : "—"}</span>}
          </div>

          {/* Average delta */}
          <div className={`${chipBase} ${deltaChipClass}`}>
            <div className="flex items-center gap-1.5">
              <span>Average Workout Δ</span>
            </div>
            <span>
              {loading || !hasAvgDelta ? "—" : `${avgDeltaPct > 0 ? "+" : avgDeltaPct < 0 ? "−" : ""}${Math.abs(avgDeltaPct)}%`}
            </span>
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}
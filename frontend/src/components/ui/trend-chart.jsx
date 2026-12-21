// Trend chart: the one look for a value over time (Est. 1RM, cardio distance, body weight, weekly volume).
// data [{x: ISO date, value}], already in the unit shown; formatValue(v) gives "185 lb". Optional average line.
// Screen readers get a one-line summary; the drawing itself is hidden from them.
import { CartesianGrid, Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "../../lib/utils";
import { formatShortDate } from "../../utils/formatDate";

const TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };
const MARGIN = { top: 8, right: 16, left: 0, bottom: 0 };
const BOX = "w-full rounded-xl border bg-card px-1 py-3";

export function trendSummary(data, { label, formatValue, formatX = formatShortDate, average }) {
  if (!data.length) return `${label}: no entries yet`;
  const first = data[0];
  const last = data[data.length - 1];
  const best = Math.max(...data.map((d) => d.value));
  const n = data.length === 1 ? "1 entry" : `${data.length} entries`;
  const span = data.length === 1 ? formatX(first.x) : `${formatX(first.x)} to ${formatX(last.x)}`;
  const change = data.length === 1 ? formatValue(first.value) : `from ${formatValue(first.value)} to ${formatValue(last.value)}`;
  return [`${label}: ${n}, ${span}, ${change}, best ${formatValue(best)}`, average != null && `average ${formatValue(average)}`]
    .filter(Boolean).join(", ");
}

export function TrendChart({
  data, label, formatValue, formatTick = formatValue, formatX = formatShortDate, average, look = "line",
  height = 224, loading, empty, className,
}) {
  const style = { height };
  if (loading) return <div role="status" aria-label={`Loading ${label}`} style={style} className={cn(BOX, "animate-pulse bg-muted", className)} />;
  if (!data.length) {
    return (
      <div style={style} className={cn(BOX, "flex items-center justify-center px-4 text-center text-sm text-muted-foreground", className)}>
        {empty || `No ${label} yet`}
      </div>
    );
  }
  const area = look === "area";
  const lastIndex = data.length - 1;
  const dot = area ? (p) => (p.index === lastIndex ? <circle key="last" cx={p.cx} cy={p.cy} r={4} fill="hsl(var(--primary))" /> : <g key={p.index} />) : { r: 3 };
  return (
    <div role="img" aria-label={trendSummary(data, { label, formatValue, formatX, average })} style={style} className={cn(BOX, className)}>
      <div aria-hidden="true" className="h-full w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={MARGIN}>
            <defs>
              <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.25} />
                <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="x" tickFormatter={(v) => formatX(v)} tick={TICK} interval="preserveStartEnd" minTickGap={28} tickLine={false} axisLine={false} />
            <YAxis tick={TICK} width={48} tickLine={false} axisLine={false} domain={["auto", "auto"]} tickFormatter={formatTick} />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8,
                color: "hsl(var(--popover-foreground))",
              }}
              labelFormatter={formatX}
              formatter={(v) => [formatValue(v), label]}
            />
            {average != null && (
              <ReferenceLine y={average} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4"
                label={{ value: "avg", position: "insideTopRight", fill: "hsl(var(--muted-foreground))", fontSize: 11 }} />
            )}
            {area ? (
              <Area isAnimationActive={false} type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2}
                fill="url(#trend-fill)" dot={dot} activeDot={{ r: 4 }} />
            ) : (
              <Line isAnimationActive={false} type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={dot} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

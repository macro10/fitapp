// Trend chart: the one look for a value over time (Est. 1RM, cardio distance, body weight, weekly volume).
// An area under a green line, a dot on the latest value. data [{x: ISO date, value, secondary?}], already in the
// unit shown; formatValue(v) gives "185 lb"; `unit` ("lb") is written once above the chart, the ticks are numbers only.
// Optional average line and a secondary series (muted line, e.g. weekly volume's "Average per workout").
// Screen readers get a one-line summary; the drawing itself is hidden from them.
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "../../lib/utils";
import { formatShortDate } from "../../utils/formatDate";

const TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };
const MARGIN = { top: 8, right: 16, left: 4, bottom: 4 };
const BOX = "w-full rounded-xl border bg-card px-1 py-3";
const PRIMARY = "hsl(var(--primary))";
const MUTED = "hsl(var(--muted-foreground))";
const NUM = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

/** A y tick: the number alone ("185", "5.3", "12,450"; "31.2k" when the chart is in thousands); the unit is the caption. */
export const plainTick = (v, thousands = false) => (thousands && v !== 0 ? `${NUM.format(v / 1000)}k` : NUM.format(v));

const STEPS = [1, 2, 2.5, 5, 10];
const clean = (v) => +v.toFixed(10); // float noise: 0.1 * 3 -> 0.3

/** Even, rounded y ticks covering every value (nulls ignored); `zero` starts the axis at 0. */
export function niceScale(values, { zero = false, count = 4 } = {}) {
  const nums = values.filter((v) => v != null && Number.isFinite(v));
  if (!nums.length) return { ticks: [0, 1], domain: [0, 1] };
  let lo = Math.min(...nums);
  let hi = Math.max(...nums);
  if (zero) lo = Math.min(0, lo);
  if (lo === hi) {
    const pad = Math.abs(hi) * 0.05 || 1;
    hi += pad;
    if (!(zero && lo === 0)) lo -= pad;
  }
  const raw = (hi - lo) / (count - 1);
  const e = 10 ** Math.floor(Math.log10(raw));
  const step = clean(STEPS.find((m) => m * e >= raw) * e);
  const first = Math.floor(clean(lo / step));
  const last = Math.ceil(clean(hi / step));
  const ticks = [];
  for (let i = first; i <= last; i += 1) ticks.push(clean(i * step));
  return { ticks, domain: [ticks[0], ticks[ticks.length - 1]] };
}

const fromTo = (first, last, fmt) => (first === last ? fmt(first) : `from ${fmt(first)} to ${fmt(last)}`);

function secondaryPart(data, label, formatValue) {
  const known = data.filter((d) => d.secondary != null);
  if (!known.length) return null;
  return `${label} ${fromTo(known[0].secondary, known[known.length - 1].secondary, formatValue)}`;
}

export function trendSummary(data, { label, formatValue, formatX = formatShortDate, average, secondaryLabel }) {
  if (!data.length) return `${label}: no entries yet`;
  const first = data[0];
  const last = data[data.length - 1];
  const best = Math.max(...data.map((d) => d.value));
  const n = data.length === 1 ? "1 entry" : `${data.length} entries`;
  const span = data.length === 1 ? formatX(first.x) : `${formatX(first.x)} to ${formatX(last.x)}`;
  const change = data.length === 1 ? formatValue(first.value) : `from ${formatValue(first.value)} to ${formatValue(last.value)}`;
  return [
    `${label}: ${n}, ${span}, ${change}, best ${formatValue(best)}`,
    average != null && `average ${formatValue(average)}`,
    secondaryLabel && secondaryPart(data, secondaryLabel, formatValue),
  ].filter(Boolean).join(", ");
}

function Key({ color, children }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

export function TrendChart({
  data, label, unit, formatValue, formatTick = plainTick, formatX = formatShortDate, formatTooltipX, average, secondary,
  zero = false, height = 224, loading, empty, className,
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
  const lastIndex = data.length - 1;
  // recharts calls these with (value, index): pass the value alone (formatShortDate's 2nd argument is `now`)
  const xTick = (v) => formatX(v);
  const tooltipX = formatTooltipX ? (v) => formatTooltipX(v) : xTick;
  const { ticks, domain } = niceScale([...data.flatMap((d) => [d.value, d.secondary]), average], { zero });
  const thousands = Math.max(...ticks) >= 10000; // every tick in k, never "32k" over "16,000"
  const yTick = (v) => formatTick(v, thousands);
  const dot = (p) => (p.index === lastIndex ? <circle key="last" cx={p.cx} cy={p.cy} r={4} fill={PRIMARY} /> : <g key={p.index} />);
  const summary = trendSummary(data, { label, formatValue, formatX, average, secondaryLabel: secondary?.label });
  return (
    <div role="img" aria-label={summary} style={style} className={cn(BOX, "flex flex-col", className)}>
      <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col">
        {(unit || secondary) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1 text-xs text-muted-foreground">
            {unit && <span>{unit}</span>}
            {secondary && <Key color={PRIMARY}>{label}</Key>}
            {secondary && <Key color={MUTED}>{secondary.label}</Key>}
          </div>
        )}
        <div className="min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={MARGIN}>
              <defs>
                <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={PRIMARY} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={PRIMARY} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="x" tickFormatter={xTick} tick={TICK} interval="preserveStartEnd" minTickGap={28}
                tickLine={false} axisLine={false} tickMargin={10} padding={{ left: 14, right: 6 }} />
              <YAxis tick={TICK} width={44} tickLine={false} axisLine={false} domain={domain} ticks={ticks} interval={0} tickFormatter={yTick} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8,
                  color: "hsl(var(--popover-foreground))",
                }}
                labelFormatter={tooltipX}
                formatter={(v, key) => [formatValue(v), key === "secondary" ? secondary.label : label]}
              />
              {average != null && (
                <ReferenceLine y={average} stroke={MUTED} strokeDasharray="4 4"
                  label={{ value: "avg", position: "insideTopRight", fill: MUTED, fontSize: 11 }} />
              )}
              <Area isAnimationActive={false} type="monotone" dataKey="value" stroke={PRIMARY} strokeWidth={2}
                fill="url(#trend-fill)" dot={dot} activeDot={{ r: 4 }} />
              {secondary && (
                <Line isAnimationActive={false} type="monotone" dataKey="secondary" stroke={MUTED} strokeWidth={1.5} dot={false} />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

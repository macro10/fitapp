import {
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { subMonths } from 'date-fns';
import { getWeeklyVolumeAnalytics } from '../../../api';
import { toDateKey } from '../../../utils/bodyWeight';
import { convertWeight, formatVolume } from '../../../utils/weight';
import { useWeightUnit } from '../../../contexts/PreferencesContext';
import { useKeptData } from '../../../hooks/useKeptData';
import { formatWeekRange, formatWeekStart } from '../../../utils/isoWeek';
import { Button } from '../../ui/button';
import { Stat } from '../../ui/stat';

const getAccentColor = () => {
  if (typeof window === 'undefined') return '#22c55e'; // fallback
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue('--primary')
    .trim();
  return raw ? `hsl(${raw})` : '#22c55e';
};

// API volumes are lb; plotted in `unit` so the axis ticks are round in that unit.
const inUnit = (rows, unit) =>
  rows.map((d) => ({
    ...d,
    totalVolume: d.totalVolume == null ? d.totalVolume : convertWeight(d.totalVolume, 'lb', unit),
    avgVolumePerWorkout: d.avgVolumePerWorkout == null ? d.avgVolumePerWorkout : convertWeight(d.avgVolumePerWorkout, 'lb', unit),
  }));

const WeeklyVolumeChart = () => {
  const unit = useWeightUnit();
  const { data, status, reload } = useKeptData("weekly-volume", async () => {
    const { weekly_volumes } = await getWeeklyVolumeAnalytics(toDateKey(subMonths(new Date(), 6)), toDateKey());
    return weekly_volumes.slice(0, -1); // the last week is the current one, still in progress
  });

  if (status === 'loading') {
    return <div role="status" aria-label="Loading weekly volume" className="h-80 animate-pulse rounded-2xl bg-muted" />;
  }

  if (status === 'error') {
    return (
      <div role="alert" className="space-y-2 text-sm">
        <p>Couldn't load your volume.</p>
        <Button variant="outline" className="h-11" onClick={reload}>Retry</Button>
      </div>
    );
  }

  if (!data.length) {
    return <p className="text-sm text-muted-foreground">Your volume shows here after your first full week.</p>;
  }

  const accent = getAccentColor();
  const latest = data[data.length - 1].totalVolume ?? 0;
  const average = data.reduce((sum, d) => sum + (d.totalVolume ?? 0), 0) / data.length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Stat value={formatVolume(latest, unit, { label: true })} label="Latest week" />
        <Stat value={formatVolume(average, unit, { label: true })} label="Weekly average" />
      </div>
      <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: accent }} />
          Total
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-slate-400" />
          Average per workout
        </li>
      </ul>
    <div className="weekly-volume-chart w-full select-none outline-none focus:outline-none focus-visible:outline-none [-webkit-tap-highlight-color:transparent]">
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart
          data={inUnit(data, unit)}
          margin={{ top: 20, right: 16, left: 0, bottom: 8 }}
        >
          <defs>
            <linearGradient id="totalArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={accent} stopOpacity={0.24} />
              <stop offset="95%" stopColor={accent} stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <CartesianGrid
            vertical={false}
            strokeDasharray="10 10"
            stroke="rgba(148, 163, 184, 0.25)"
          />

          <XAxis
            dataKey="week"
            stroke="#888888"
            tick={{ fill: '#9CA3AF', fontSize: 12 }}
            tickFormatter={formatWeekStart}
            interval="preserveStartEnd"
            minTickGap={28}
            height={24}
            tickMargin={10}
          />

          <YAxis
            stroke="#888888"
            tick={{ fill: '#9CA3AF' }}
            width={42}
            tickFormatter={(value) => (value === 0 ? '' : formatVolume(value, unit, { from: unit, style: 'k', digits: 0 }))}
            tickCount={4}
            axisLine={{ stroke: 'rgba(148, 163, 184, 0.45)', strokeWidth: 1.25, strokeLinecap: 'round' }}
            tickLine={false}
          />

          <Tooltip
            cursor={{ stroke: 'rgba(148, 163, 184, 0.35)', strokeDasharray: '3 3' }}
            contentStyle={{
              backgroundColor: 'rgba(24, 24, 27, 0.95)',
              border: '1px solid rgba(148,163,184,0.2)',
              borderRadius: '8px',
              color: '#ffffff',
              padding: '10px',
            }}
            formatter={(value, name) => {
              const isTotal = name === 'Total' || name === 'Total Volume';
              const color = isTotal ? accent : '#94a3b8';
              return [formatVolume(value, unit, { from: unit, style: 'k' }), name, { color }];
            }}
            labelFormatter={formatWeekRange}
            wrapperStyle={{ zIndex: 1000 }}
            itemSorter={(item) => (item.dataKey === 'totalVolume' ? -1 : 1)}
          />

          {/* Total as filled area (primary), Average as secondary line */}
          <Area
            isAnimationActive={false}
            type="monotone"
            dataKey="totalVolume"
            name="Total"
            stroke={accent}
            fill="url(#totalArea)"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, strokeWidth: 0, fill: accent }}
          />

          <Line
            isAnimationActive={false}
            type="monotone"
            dataKey="avgVolumePerWorkout"
            name="Average"
            stroke="#94a3b8"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 5, strokeWidth: 0 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
    </div>
  );
};

export default WeeklyVolumeChart;
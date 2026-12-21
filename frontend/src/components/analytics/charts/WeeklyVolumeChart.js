import { subMonths } from 'date-fns';
import { getWeeklyVolumeAnalytics } from '../../../api';
import { toDateKey } from '../../../utils/bodyWeight';
import { convertWeight, formatVolume } from '../../../utils/weight';
import { useWeightUnit } from '../../../contexts/PreferencesContext';
import { useKeptData } from '../../../hooks/useKeptData';
import { formatWeekRange, formatWeekStart } from '../../../utils/isoWeek';
import { Button } from '../../ui/button';
import { Stat } from '../../ui/stat';
import { TrendChart } from '../../ui/trend-chart';

// API volumes are lb; plotted in `unit` so the axis ticks are round in that unit. A week without workouts is 0.
const toLb = (v, unit) => (v == null ? null : convertWeight(v, 'lb', unit));
const inUnit = (rows, unit) =>
  rows.map((d) => ({ x: d.week, value: toLb(d.totalVolume, unit) ?? 0, secondary: toLb(d.avgVolumePerWorkout, unit) }));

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

  const latest = data[data.length - 1].totalVolume ?? 0;
  const average = data.reduce((sum, d) => sum + (d.totalVolume ?? 0), 0) / data.length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Stat value={formatVolume(latest, unit, { label: true })} label="Latest week" />
        <Stat value={formatVolume(average, unit, { label: true })} label="Weekly average" />
      </div>
      <TrendChart
        data={inUnit(data, unit)}
        label="Total volume"
        unit={unit}
        zero
        height={320}
        formatValue={(v) => formatVolume(v, unit, { from: unit, label: true })}
        formatX={formatWeekStart}
        formatTooltipX={formatWeekRange}
        secondary={{ label: 'Average per workout' }}
        className="weekly-volume-chart select-none [-webkit-tap-highlight-color:transparent]"
      />
    </div>
  );
};

export default WeeklyVolumeChart;
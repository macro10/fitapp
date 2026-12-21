import { render, screen } from '@testing-library/react';
import WeeklyVolumeChart from '../WeeklyVolumeChart';
import { getWeeklyVolumeAnalytics } from '../../../../api';

jest.mock('../../../../api', () => ({ getWeeklyVolumeAnalytics: jest.fn() }));

beforeAll(() => {
  if (!global.ResizeObserver) global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

test('latest full week and the weekly average in the unit, with a legend for both lines', async () => {
  getWeeklyVolumeAnalytics.mockResolvedValue({ weekly_volumes: [
    { week: '2026-W49', totalVolume: 1000, avgVolumePerWorkout: 500 },
    { week: '2026-W50', totalVolume: 3000, avgVolumePerWorkout: 1500 },
    { week: '2026-W51', totalVolume: 9999, avgVolumePerWorkout: 9999 }, // current week, left out
  ] });
  render(<WeeklyVolumeChart />);
  expect((await screen.findByText('Latest week')).previousSibling).toHaveTextContent('3.0k lb');
  expect(screen.getByText('Weekly average').previousSibling).toHaveTextContent('2.0k lb');
  expect(screen.getByRole('img', { name: /^Total volume: 2 entries, .*Average per workout from 500 lb to 1\.5k lb$/ })).toBeInTheDocument();
  expect(screen.getByText('Total volume')).toBeInTheDocument(); // legend keys
  expect(screen.getByText('Average per workout')).toBeInTheDocument();
});

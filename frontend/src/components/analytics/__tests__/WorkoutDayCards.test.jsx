// This Week and Top Workouts read the Workout Day and the user's local date.
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CurrentWeekCard from '../cards/CurrentWeekCard';
import TopWorkoutsCard from '../cards/TopWorkoutsCard';
import { getTopWorkouts, getWeeklyVolumeAnalytics } from '../../../api';

jest.mock('../../../api', () => ({
  getTopWorkouts: jest.fn(),
  getWeeklyVolumeAnalytics: jest.fn(),
}));

afterEach(() => jest.useRealTimers());

test('This Week asks up to the local today and shows an empty current week as 0', async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1)); // 1 AM: another UTC date east of Greenwich
  getWeeklyVolumeAnalytics.mockResolvedValue({ weekly_volumes: [
    { week: '2026-W50', totalVolume: 5000, avgVolumePerWorkout: 2500, workoutCount: 2 },
    { week: '2026-W51', totalVolume: 0, avgVolumePerWorkout: 0, workoutCount: 0 },
  ] });
  render(<CurrentWeekCard />);
  await waitFor(() => expect(screen.getByText('Workouts').closest('div').parentElement).toHaveTextContent('Workouts0'));
  expect(getWeeklyVolumeAnalytics).toHaveBeenCalledWith('2026-06-16', '2026-12-16');
  expect(screen.queryByText('5,000')).not.toBeInTheDocument();
});

const chip = (label) => screen.getByText(label).closest('.rounded-full');

// No average this week: no workouts yet, or only cardio (no volume)
test.each([['no workouts', 0], ['only cardio', 1]])('a week with %s has no average and no warning colors', async (_, workoutCount) => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 12)); // Wednesday
  getWeeklyVolumeAnalytics.mockResolvedValue({ weekly_volumes: [
    { week: '2026-W50', totalVolume: 5000, avgVolumePerWorkout: 2500, workoutCount: 2 },
    { week: '2026-W51', totalVolume: 0, avgVolumePerWorkout: 0, workoutCount },
  ] });
  const { container } = render(<CurrentWeekCard />);
  const pace = await screen.findByText(/^behind/);
  expect(chip('Average Workout')).toHaveTextContent(/^Average Workout—$/);
  expect(chip('Average Workout Δ')).toHaveTextContent(/^Average Workout Δ—$/);
  expect(container).not.toHaveTextContent('100%');
  expect(container.querySelector('.lucide-trending-down')).toBeNull();
  for (const el of [pace, chip('Average Workout'), chip('Average Workout Δ')]) {
    expect(el.getAttribute('class')).not.toMatch(/red|yellow/);
  }
});

test('This Week still compares averages once there is one', async () => {
  getWeeklyVolumeAnalytics.mockResolvedValue({ weekly_volumes: [
    { week: '2026-W50', totalVolume: 5000, avgVolumePerWorkout: 2500, workoutCount: 2 },
    { week: '2026-W51', totalVolume: 3000, avgVolumePerWorkout: 3000, workoutCount: 1 },
  ] });
  render(<CurrentWeekCard />);
  expect(await screen.findByText('+20%')).toBeInTheDocument();
  expect(chip('Average Workout')).toHaveTextContent('3,000');
});

test('Top Workouts shows the Workout Day in any time zone', async () => {
  getTopWorkouts.mockResolvedValue({ top_workouts: [
    { id: 1, name: 'Leg Workout', date: '2026-12-08T23:00:00Z', workout_day: '2026-12-09', total_volume: 9000, exercise_count: 2 },
  ] });
  render(<MemoryRouter><TopWorkoutsCard /></MemoryRouter>);
  expect(await screen.findByText('Dec 9, 2026')).toBeInTheDocument();
});

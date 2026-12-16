// Top Workouts reads the Workout Day.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TopWorkoutsCard from '../cards/TopWorkoutsCard';
import { getTopWorkouts } from '../../../api';

jest.mock('../../../api', () => ({
  getTopWorkouts: jest.fn(),
}));

test('Top Workouts shows the Workout Day in any time zone', async () => {
  getTopWorkouts.mockResolvedValue({ top_workouts: [
    { id: 1, name: 'Leg Workout', date: '2026-12-08T23:00:00Z', workout_day: '2026-12-09', total_volume: 9000, exercise_count: 2 },
  ] });
  render(<MemoryRouter><TopWorkoutsCard /></MemoryRouter>);
  expect(await screen.findByText('Dec 9, 2026')).toBeInTheDocument();
});

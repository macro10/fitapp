import { useState } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ExerciseHistoryDialog } from '../ExerciseHistoryDialog';

function Harness(props) {
  const [open, setOpen] = useState(true);
  return <ExerciseHistoryDialog open={open} onOpenChange={setOpen} {...props} />;
}

const year = new Date().getFullYear();
const sessions = [
  { id: 2, date: `${year}-11-28T15:00:00Z`, workout_day: `${year}-11-28`, reps_per_set: [10, 8], weights_per_set: [135, 145] },
  { id: 1, date: `${year}-11-20T15:00:00Z`, workout_day: `${year}-11-20`, reps_per_set: [10], weights_per_set: [125] },
];

it('shows a table of past sessions, newest first', () => {
  render(<Harness exerciseName="Bench Press" sessions={sessions} />);
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Bench Press history')).toBeInTheDocument();
  const rows = within(dialog).getAllByRole('row').slice(1);
  expect(rows).toHaveLength(2);
  expect(within(rows[0]).getByText('Nov 28')).toBeInTheDocument();
  expect(within(rows[0]).getByText('10@135, 8@145')).toBeInTheDocument();
  expect(within(rows[0]).getByText('145')).toBeInTheDocument();
  expect(within(rows[0]).getByText('2,510')).toBeInTheDocument();
  expect(within(rows[1]).getByText('Nov 20')).toBeInTheDocument();
});

it('shows an empty state when the exercise was never done', () => {
  render(<Harness sessions={[]} />);
  expect(screen.getByTestId('history-empty')).toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('shows loading / error states instead of the empty state', () => {
  const { unmount } = render(<Harness loading />);
  expect(screen.getByTestId('history-loading')).toBeInTheDocument();
  expect(screen.queryByTestId('history-empty')).not.toBeInTheDocument();
  unmount();
  render(<Harness error />);
  expect(screen.getByTestId('history-error')).toBeInTheDocument();
  expect(screen.queryByTestId('history-empty')).not.toBeInTheDocument();
});

it('closes via the close button', () => {
  render(<Harness sessions={sessions} />);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /close/i }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('lists cardio sessions as date · duration · distance · pace (no volume)', () => {
  const cardioSessions = [
    { id: 4, date: `${year}-11-28T15:00:00Z`, workout_day: `${year}-11-28`, duration_sec: 1800, distance: '3.10', distance_unit: 'mi', sets: 0, reps_per_set: [], weights_per_set: [] },
    { id: 3, date: `${year}-11-20T15:00:00Z`, workout_day: `${year}-11-20`, duration_sec: 1200, distance: null, distance_unit: null, sets: 0, reps_per_set: [], weights_per_set: [] },
  ];
  render(<Harness exerciseName="Running" sessions={cardioSessions} />);
  const dialog = screen.getByRole('dialog');
  const headers = within(dialog).getAllByRole('columnheader').map((h) => h.textContent);
  expect(headers).toEqual(['Date', 'Duration', 'Distance', 'Pace']);
  const rows = within(dialog).getAllByRole('row').slice(1);
  expect(rows.map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent))).toEqual([
    ['Nov 28', '30:00', '3.1 mi', '9:41/mi'],
    ['Nov 20', '20:00', '—', '—'],
  ]);
  expect(dialog).not.toHaveTextContent(/volume|0 lb/i);
});

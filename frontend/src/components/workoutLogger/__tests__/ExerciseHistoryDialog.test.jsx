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

const S = '\u00a0';

it('lists past sessions newest first, with a Top set / Volume switch', () => {
  render(<Harness exerciseName="Bench Press" sessions={sessions} />);
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Bench Press history')).toBeInTheDocument();
  const rows = within(dialog).getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  expect(within(rows[0]).getByText('Nov 28')).toBeInTheDocument();
  expect(within(rows[0]).getByText(`10 @ 135 · 8 @ 145 lb`)).toBeInTheDocument();
  expect(within(rows[0]).getByText(`145 lb`)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('radio', { name: 'Volume' }));
  expect(within(within(dialog).getAllByRole('listitem')[0]).getByText(`2,510 lb`)).toBeInTheDocument();
  expect(within(rows[1]).getByText('Nov 20')).toBeInTheDocument();
});

it('shows an empty state when the exercise was never done', () => {
  render(<Harness sessions={[]} />);
  expect(screen.getByTestId('history-empty')).toBeInTheDocument();
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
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

it('lists cardio sessions: distance, then duration · distance · pace (no volume)', () => {
  const cardioSessions = [
    { id: 4, date: `${year}-11-28T15:00:00Z`, workout_day: `${year}-11-28`, duration_sec: 1800, distance: '3.10', distance_unit: 'mi', sets: 0, reps_per_set: [], weights_per_set: [] },
    { id: 3, date: `${year}-11-20T15:00:00Z`, workout_day: `${year}-11-20`, duration_sec: 1200, distance: null, distance_unit: null, sets: 0, reps_per_set: [], weights_per_set: [] },
  ];
  render(<Harness exerciseName="Running" sessions={cardioSessions} />);
  const dialog = screen.getByRole('dialog');
  const rows = within(dialog).getAllByRole('listitem');
  expect(rows.map((r) => r.textContent)).toEqual(["Nov 283.1\u00a0mi30:00 · 3.1\u00a0mi · 9:41/mi", "Nov 20—20:00"]);
  expect(within(dialog).queryByRole('radiogroup')).not.toBeInTheDocument();
  expect(dialog).not.toHaveTextContent(/volume|0 lb/i);
});

it('keeps the whole title (no truncation)', () => {
  render(<Harness exerciseName="Single-Arm Dumbbell Romanian Deadlift" sessions={sessions} />);
  expect(screen.getByText('Single-Arm Dumbbell Romanian Deadlift history')).not.toHaveClass('truncate');
});

it('shows 7 sessions, then all of them after Show all', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({
    id: 100 + i, date: `${year}-10-${String(20 - i).padStart(2, '0')}T15:00:00Z`, workout_day: `${year}-10-${String(20 - i).padStart(2, '0')}`,
    reps_per_set: [8], weights_per_set: [100],
  }));
  render(<Harness exerciseName="Bench Press" sessions={many} />);
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(7);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Show all 9' }));
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(9);
});

it('shows a neutral error (no red)', () => {
  render(<Harness error />);
  expect(screen.getByTestId('history-error')).not.toHaveClass('text-destructive');
});

it('shows sets logged in the other unit with the preference in parens', () => {
  const kg = [{ id: 3, date: `${year}-11-28T15:00:00Z`, workout_day: `${year}-11-28`, reps_per_set: [8, 8, 8], weights_per_set: [100, 100, 100], weight_unit: 'kg' }];
  render(<Harness exerciseName="Bench Press" sessions={kg} />);
  const row = within(screen.getByRole('dialog')).getAllByRole('listitem')[0];
  expect(within(row).getByText(`8 · 8 · 8 @ 100 kg (220.5 lb)`)).toBeInTheDocument();
  expect(within(row).getByText(`220.5 lb`)).toBeInTheDocument();
});

it('marks PR sessions (records endpoint prs) with the gold PR mark; no prs = no marks', () => {
  const { unmount } = render(<Harness exerciseName="Bench Press" sessions={sessions.map((s) => ({ ...s, workout_id: s.id * 10 }))}
    prs={[{ workout_id: 20, kind: 'heaviest', value: 145, unit: 'lb' }]} />);
  const rows = within(screen.getByRole('dialog')).getAllByRole('listitem');
  expect(within(rows[0]).getByText('PR')).toBeInTheDocument();
  expect(within(rows[1]).queryByText('PR')).not.toBeInTheDocument();
  unmount();
  render(<Harness exerciseName="Bench Press" sessions={sessions} prs={null} />);
  expect(within(screen.getByRole('dialog')).queryByText('PR')).not.toBeInTheDocument();
});

it('keeps cardio-shaped rows of a strength exercise, with the cardio line', () => {
  const cardio = { id: 3, date: `${year}-11-24T15:00:00Z`, workout_day: `${year}-11-24`, sets: 0, reps_per_set: [], weights_per_set: [],
    duration_sec: 1800, distance: '5.00', distance_unit: 'km' };
  render(<Harness exerciseName="Bench Press" exercise={{ id: 1, category: 'strength' }} sessions={[sessions[0], cardio, sessions[1]]} />);
  const rows = within(screen.getByRole('dialog')).getAllByRole('listitem');
  expect(rows).toHaveLength(3);
  expect(within(rows[1]).getByText('Nov 24')).toBeInTheDocument();
  expect(rows[1].textContent).toContain(`30:00 · 5${S}km`);
});

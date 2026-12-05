import { render, screen, fireEvent, within } from '@testing-library/react';
import { SetLogger } from '../SetLogger';

const renderLogger = (props = {}) =>
  render(<SetLogger setNumber={1} onComplete={() => {}} onBack={() => {}} {...props} />);

describe('SetLogger last-session line', () => {
  it('shows the last-session line when provided', () => {
    renderLogger({ lastSessionLine: 'Last: 10/8/8 @ 135 · Nov 28' });
    expect(screen.getByText('Last: 10/8/8 @ 135 · Nov 28')).toBeInTheDocument();
  });

  it('renders no line when there is no history', () => {
    renderLogger({ lastSessionLine: null });
    expect(screen.queryByTestId('last-session-line')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Last:/)).not.toBeInTheDocument();
  });

  it('still renders the pickers and Add Set', () => {
    renderLogger();
    expect(screen.getByText('How many reps?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add set/i })).toBeInTheDocument();
  });
});

describe('SetLogger history dialog', () => {
  const year = new Date().getFullYear();
  const sessions = [
    { id: 2, date: `${year}-11-28T15:00:00Z`, reps_per_set: [10, 8], weights_per_set: [135, 145] },
    { id: 1, date: `${year}-11-20T15:00:00Z`, reps_per_set: [10], weights_per_set: [125] },
  ];

  it('opens a table of past sessions, newest first', () => {
    renderLogger({ exerciseName: 'Bench Press', historySessions: sessions });
    fireEvent.click(screen.getByRole('button', { name: /history/i }));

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
    renderLogger({ historySessions: [] });
    fireEvent.click(screen.getByRole('button', { name: /history/i }));
    expect(within(screen.getByRole('dialog')).getByTestId('history-empty')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows loading / error states instead of the empty state', () => {
    const { unmount } = renderLogger({ historyLoading: true });
    fireEvent.click(screen.getByRole('button', { name: /history/i }));
    expect(screen.getByTestId('history-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('history-empty')).not.toBeInTheDocument();
    unmount();

    renderLogger({ historyError: true });
    fireEvent.click(screen.getByRole('button', { name: /history/i }));
    expect(screen.getByTestId('history-error')).toBeInTheDocument();
    expect(screen.queryByTestId('history-empty')).not.toBeInTheDocument();
  });

  it('closes without losing the logger or its picker state', () => {
    const onComplete = jest.fn();
    renderLogger({ historySessions: sessions, setNumber: 3, onComplete });
    fireEvent.click(screen.getByRole('button', { name: /history/i }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /close/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Set 3')).toBeInTheDocument();
    expect(onComplete).not.toHaveBeenCalled();
  });
});

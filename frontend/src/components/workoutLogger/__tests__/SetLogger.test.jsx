import { render, screen } from '@testing-library/react';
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

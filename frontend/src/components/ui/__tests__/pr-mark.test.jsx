import { render, screen } from '@testing-library/react';
import PrMark from '../pr-mark';

test('shows the short PR label with a decorative trophy', () => {
  render(<PrMark label="2 PRs" />);
  expect(screen.getByText('2 PRs')).toBeInTheDocument();
  expect(screen.getByTestId('pr-trophy')).toHaveAttribute('aria-hidden', 'true');
});

test('without a label it is only the trophy, adding no text', () => {
  const { container } = render(<PrMark />);
  expect(screen.getByTestId('pr-trophy')).toBeInTheDocument();
  expect(container).toHaveTextContent(/^$/);
});

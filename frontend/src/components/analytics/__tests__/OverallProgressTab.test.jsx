import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import OverallProgressTab from '../tabs/OverallProgressTab';

let mockReady;
jest.mock('../cards/HabitGoalCard', () => ({ onChange, onAsking, onReady }) => {
  mockReady.habit = onReady;
  mockReady.asking = onAsking;
  return <button onClick={() => onChange()}>habit</button>;
});
jest.mock('../cards/NextStepCard', () => ({ refresh, quiet, onReady }) => {
  mockReady.next = onReady;
  return <div>{quiet ? 'quiet' : 'next'} {refresh}</div>;
});
jest.mock('../cards/StrengthGoalsCard', () => ({ onReady }) => {
  mockReady.goals = onReady;
  return <div>strength</div>;
});
jest.mock('../cards/MuscleBalanceCard', () => () => <div>muscles</div>);
jest.mock('../cards/BestLiftsCard', () => () => <div>lifts</div>);

beforeEach(() => { mockReady = {}; });
afterEach(() => jest.useRealTimers());

test('the order: Weekly goal, Worth a look, Strength goals, Areas, Best lifts, Earlier weeks; no card can widen the page', () => {
  const { container } = render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  expect(container).toHaveTextContent(/^habitnext 0strengthmuscleslifts ?Earlier weeks$/);
  expect(screen.getByText('habit').parentElement).toHaveClass('grid', 'grid-cols-1');
});

test('no separate Consistency card and no link to Weekly volume: the Weekly goal card has the row', () => {
  render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  expect(screen.queryByText(/consistency/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Weekly volume' })).not.toBeInTheDocument();
});

test('a changed Habit Goal or Break loads the Next Step again', () => {
  render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  fireEvent.click(screen.getByText('habit'));
  expect(screen.getByText('next 1')).toBeInTheDocument();
});

test('the cards under the first one appear together, once the top ones have their answers', () => {
  render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  act(() => { mockReady.next(); mockReady.goals(); mockReady.goals(); });
  expect(screen.getByText('strength').parentElement).toHaveClass('hidden');
  act(() => mockReady.habit());
  expect(screen.getByText('strength').parentElement).toHaveClass('contents');
});

test('a slow answer does not hold the page back', () => {
  jest.useFakeTimers();
  render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  act(() => jest.advanceTimersByTime(799));
  expect(screen.getByText('strength').parentElement).toHaveClass('hidden');
  act(() => jest.advanceTimersByTime(1));
  expect(screen.getByText('strength').parentElement).toHaveClass('contents');
});

test('no suggestion while the Habit Goal setup is asking', () => {
  render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  act(() => mockReady.asking(true));
  expect(screen.getByText('quiet 0')).toBeInTheDocument();
});

test('"Earlier weeks" opens the list of recaps', () => {
  render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);
  expect(screen.getByText('Earlier weeks').closest('a')).toHaveAttribute('href', '/recap');
});

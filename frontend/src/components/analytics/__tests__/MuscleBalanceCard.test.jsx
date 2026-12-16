// Muscle balance on Progress: six groups against the user's own usual, as a list with a decorative body map.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { getMuscleBalance } from '../../../api';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn() }));

beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1)); });
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

const group = (muscle_group, state, recent_sets = 0, usual_sets = null, last_trained = null) =>
  ({ muscle_group, state, recent_sets, usual_sets, last_trained, days_since: null });
const GROUPS = [
  group('chest', 'above', 10, 8, '2026-12-15'),
  group('back', 'usual', 6.5, 8, '2026-12-14'),
  group('shoulders', 'less', 0, 2.4, '2025-12-04'),
  group('arms', 'less', 0.5, 3),
  group('legs', 'less', 1, 8, '2026-12-15'), // trained yesterday, but far under its usual
  group('core', 'none', 0, 0),
];
const NEVER = GROUPS.map((g) => group(g.muscle_group, 'none'));
const mockGroups = (groups) => getMuscleBalance.mockResolvedValue({ groups });
const rows = async () => within(await screen.findByRole('list', { name: 'Muscle groups' })).getAllByRole('button');

test('every group says in words how it compares; the map is decorative', async () => {
  mockGroups(GROUPS);
  const { container } = render(<MuscleBalanceCard />);
  expect((await rows()).map((r) => r.textContent)).toEqual([
    'Chest Above', 'Back Usual', 'Shoulders Last: Dec 4, 2025', 'Arms Less', 'Legs Less', 'Core Not yet',
  ]);
  expect(getMuscleBalance).toHaveBeenCalledWith('2026-12-16');
  expect(screen.getByText('vs your usual')).toBeInTheDocument();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();

  const fills = (name) => new Set([...container.querySelectorAll(`[data-group="${name}"]`)].map((el) => el.getAttribute('class')));
  expect(fills('chest')).toEqual(new Set(['fill-primary']));
  expect(fills('back')).toEqual(new Set(['fill-primary/60']));
  expect(fills('legs')).toEqual(fills('core'));
  expect(fills('legs')).not.toEqual(fills('back'));
});

test('a week without strength training claims nothing: dates, in the neutral color', async () => {
  mockGroups([group('chest', 'resting', 0, 8, '2026-12-08'), group('arms', 'resting', 0, 2), ...NEVER.slice(2)]);
  const { container } = render(<MuscleBalanceCard />);
  const [chest, arms] = await rows();
  expect(chest).toHaveTextContent('Chest Last: Dec 8');
  expect(arms).toHaveTextContent('Arms 0 sets');
  const fill = (name) => container.querySelector(`[data-group="${name}"]`).getAttribute('class');
  expect(fill('chest')).toBe(fill('legs'));
});

test('tapping a group shows one line with its sets; tapping it again hides it', async () => {
  mockGroups(GROUPS);
  render(<MuscleBalanceCard />);
  const [chest, back] = await rows();
  fireEvent.click(chest);
  expect(screen.getByText('10 sets in the last 7 days, usually 8')).toBeInTheDocument();
  fireEvent.click(back);
  expect(back).toHaveAttribute('aria-pressed', 'true');
  expect(chest).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByText('6.5 sets in the last 7 days, usually 8')).toBeInTheDocument();
  expect(screen.queryByText(/^10 sets/)).not.toBeInTheDocument();
  fireEvent.click(back);
  expect(screen.queryByText(/in the last 7 days/)).not.toBeInTheDocument();
});

test('with little history a group shows its sets, without a comparison', async () => {
  mockGroups([group('chest', 'new', 1, null, '2026-12-15'), group('back', 'new', 4, null, '2026-12-15'), ...NEVER.slice(2)]);
  render(<MuscleBalanceCard />);
  const [chest, back] = await rows();
  expect(chest).toHaveTextContent('Chest 1 set');
  expect(back).toHaveTextContent('Back 4 sets');
  fireEvent.click(chest);
  expect(screen.getByText('1 set in the last 7 days')).toBeInTheDocument();
});

test('no strength workouts yet: a short invitation, no map or list', async () => {
  mockGroups(NEVER);
  const { container } = render(<MuscleBalanceCard />);
  expect(await screen.findByText('Your muscle groups show up here after your first strength workout.')).toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
  expect(container.querySelector('svg')).toBeNull();
});

test('a failed load can be retried', async () => {
  getMuscleBalance.mockRejectedValueOnce(new Error('offline'));
  render(<MuscleBalanceCard />);
  expect(screen.getByRole('status', { name: 'Loading muscle balance' })).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your muscle balance.");
  mockGroups(GROUPS);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await rows()).toHaveLength(6);
});

test('reopened: it refreshes quietly, and a failed refresh keeps the list', async () => {
  mockGroups(GROUPS);
  render(<MuscleBalanceCard />);
  fireEvent.click((await rows())[0]);

  mockGroups([group('chest', 'usual', 9, 8, '2026-12-15'), ...GROUPS.slice(1)]);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('list', { name: 'Muscle groups' })).toBeInTheDocument(); // no flash while loading
  expect(await screen.findByText('9 sets in the last 7 days, usually 8')).toBeInTheDocument();

  getMuscleBalance.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { fireEvent(document, new Event('visibilitychange')); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(await rows()).toHaveLength(6);
});

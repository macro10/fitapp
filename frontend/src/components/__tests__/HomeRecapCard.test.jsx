import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { dismissRecap, getRecapCard } from '../../api';
import { toDateKey } from '../../utils/bodyWeight';
import { dropKept, setKept } from '../../utils/keptPages';
import { RECAP_CARD_KEY } from '../../utils/keptWorkouts';
import { recapCardWeek } from '../../hooks/useRecapCard';
import WorkoutListPage from '../WorkoutListPage';

import { NavigationProvider } from '../../contexts/NavigationContext';
jest.mock('../../api', () => ({
  ...jest.requireActual('../../api'), getRecapCard: jest.fn(), dismissRecap: jest.fn(),
}));
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: jest.fn() }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: 'tok', username: 'noah', logout: jest.fn() }) }));
let mockWorkouts;
const mockDelete = jest.fn();
const mockLoad = jest.fn();
jest.mock('../../contexts/WorkoutContext', () => ({
  useWorkouts: () => ({ workouts: mockWorkouts, loading: false, error: null, loadWorkouts: mockLoad, deleteWorkout: mockDelete }),
}));

const SUNDAY = new Date(2026, 11, 20, 12);
const MONDAY = new Date(2026, 11, 21, 9);
const TUESDAY = new Date(2026, 11, 22, 9);
const workout = { id: 1, name: 'Arm Workout', date: SUNDAY.toISOString(), workout_day: toDateKey(SUNDAY), total_volume: 1900 };
const card = { starts_on: '2026-12-14', finished: false, trained_days: 3, lead: { kind: 'days', trained_days: 3 } };
const home = <MemoryRouter><NavigationProvider seed={false}><WorkoutListPage /></NavigationProvider></MemoryRouter>;
const later = () => {
  let answer;
  getRecapCard.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  return (value) => act(async () => answer(value));
};
/** An app start: no workouts yet, then they come. */
const start = () => {
  mockWorkouts = [];
  const { rerender } = render(home);
  mockWorkouts = [workout];
  rerender(<MemoryRouter><NavigationProvider seed={false}><WorkoutListPage /></NavigationProvider></MemoryRouter>);
};
const list = () => screen.queryByTestId('week-hero');
const cardLink = () => screen.queryByRole('link', { name: 'Your week' });

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(SUNDAY);
  dropKept(RECAP_CARD_KEY);
  mockLoad.mockResolvedValue();
  mockDelete.mockResolvedValue();
  dismissRecap.mockResolvedValue();
  getRecapCard.mockReset();
});

afterEach(() => jest.useRealTimers());

test('at app start the list waits for the card and both come together, the card first', async () => {
  const answer = later();
  start();
  expect(screen.getByRole('status', { name: 'Loading workouts' })).toBeInTheDocument();
  expect(list()).toBeNull();
  await answer(card);
  expect(cardLink().compareDocumentPosition(list())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test('the list does not wait long, and a late card stays away until the next visit', async () => {
  const answer = later();
  start();
  act(() => { jest.advanceTimersByTime(1500); });
  expect(list()).toBeInTheDocument();
  await answer(card);
  expect(cardLink()).toBeNull();
});

test('a failed card does not hold up the list', async () => {
  getRecapCard.mockRejectedValue(new Error('offline'));
  start();
  await waitFor(() => expect(list()).toBeInTheDocument());
  expect(cardLink()).toBeNull();
});

test('back on Home the list and a kept card show at once', async () => {
  const answer = later();
  setKept(RECAP_CARD_KEY, card);
  mockWorkouts = [workout];
  render(home);
  expect(list()).toBeInTheDocument();
  expect(cardLink()).toBeInTheDocument();
  await answer(card);
});

test('a list that shows at once is not pushed down by a card that comes later', async () => {
  const answer = later();
  mockWorkouts = [workout];
  render(home);
  expect(list()).toBeInTheDocument();
  await answer(card);
  expect(cardLink()).toBeNull();
});

test('Not now removes the card and moves the focus to the title', async () => {
  getRecapCard.mockResolvedValue(card);
  start();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
  await waitFor(() => expect(cardLink()).toBeNull());
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
});

test('only on Sunday and Monday, each about its own week; other days neither ask nor wait', async () => {
  expect([SUNDAY, MONDAY, TUESDAY].map((day) => recapCardWeek(day))).toEqual(['2026-12-14', '2026-12-14', null]);
  jest.setSystemTime(TUESDAY);
  setKept(RECAP_CARD_KEY, card); // Monday's
  start();
  expect(list()).toBeInTheDocument();
  expect(cardLink()).not.toBeInTheDocument();
  expect(getRecapCard).not.toHaveBeenCalled();
});

test('a card that is there stays for this visit when a refresh has none', async () => {
  setKept(RECAP_CARD_KEY, card);
  const answer = later();
  mockWorkouts = [workout];
  render(home);
  expect(cardLink()).toBeInTheDocument();
  await answer(null);
  expect(cardLink()).toBeInTheDocument();
});

test('a Not now that could not be saved keeps the card, and the focus on the button', async () => {
  getRecapCard.mockResolvedValue(card);
  dismissRecap.mockRejectedValue(new Error('500'));
  start();
  const button = await screen.findByRole('button', { name: 'Not now' });
  button.focus();
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toHaveFocus();
  await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'false'));
  expect(button).toHaveFocus();
  expect(cardLink()).toBeInTheDocument();
});

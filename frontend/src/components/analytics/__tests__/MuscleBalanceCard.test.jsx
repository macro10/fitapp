// Muscle balance on Progress: six groups against the user's own usual, as a list with a decorative body map.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { getMuscleBalance, getProfile, updateProfile } from '../../../api';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn(), getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const renderCard = () => render(<PreferencesProvider><MuscleBalanceCard /></PreferencesProvider>);

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1));
  localStorage.setItem('gender', 'female');
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
});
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
  const { container } = renderCard();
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
  const { container } = renderCard();
  const [chest, arms] = await rows();
  expect(chest).toHaveTextContent('Chest Last: Dec 8');
  expect(arms).toHaveTextContent('Arms 0 sets');
  const fill = (name) => container.querySelector(`[data-group="${name}"]`).getAttribute('class');
  expect(fill('chest')).toBe(fill('legs'));
});

test('tapping a group shows one line with its sets; tapping it again hides it', async () => {
  mockGroups(GROUPS);
  renderCard();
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
  renderCard();
  const [chest, back] = await rows();
  expect(chest).toHaveTextContent('Chest 1 set');
  expect(back).toHaveTextContent('Back 4 sets');
  fireEvent.click(chest);
  expect(screen.getByText('1 set in the last 7 days')).toBeInTheDocument();
});

test('no strength workouts yet: a short invitation, no map or list', async () => {
  mockGroups(NEVER);
  const { container } = renderCard();
  expect(await screen.findByText('Your muscle groups show up here after your first strength workout.')).toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
  expect(container.querySelector('svg')).toBeNull();
});

test('a failed load can be retried', async () => {
  getMuscleBalance.mockRejectedValueOnce(new Error('offline'));
  renderCard();
  expect(screen.getByRole('status', { name: 'Loading muscle balance' })).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your muscle balance.");
  mockGroups(GROUPS);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await rows()).toHaveLength(6);
});

test('reopened: it refreshes quietly, and a failed refresh keeps the list', async () => {
  mockGroups(GROUPS);
  renderCard();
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

describe('the body figure', () => {
  const notChosen = () => {
    localStorage.removeItem('gender');
    getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
    mockGroups(GROUPS);
  };
  const picker = () => screen.findByRole('group', { name: 'Pick your figure' });
  const chest = (container) => container.querySelector('[data-group="chest"]').getAttribute('d');

  test('follows the gender, front and back, both halves of every muscle, without ids', async () => {
    mockGroups(GROUPS);
    const first = renderCard();
    await rows();
    expect(first.container.querySelectorAll('svg')).toHaveLength(2);
    expect(first.container.querySelectorAll('[data-group="chest"]')).toHaveLength(2);
    expect(first.container.querySelector('svg [id]')).toBeNull();
    const female = chest(first.container);
    first.unmount();

    localStorage.setItem('gender', 'male');
    getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'male' });
    const second = renderCard();
    await rows();
    expect(chest(second.container)).not.toBe(female);
  });

  test('not chosen yet: both figures to pick from while the list works; one tap saves', async () => {
    notChosen();
    updateProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'male' });
    renderCard();
    const choices = within(await picker()).getAllByRole('button');
    expect(choices.map((b) => b.textContent)).toEqual(['Female', 'Male']);
    fireEvent.click((await rows())[0]);
    expect(screen.getByText('10 sets in the last 7 days, usually 8')).toBeInTheDocument();

    await act(async () => { fireEvent.click(choices[1]); });
    expect(updateProfile).toHaveBeenCalledWith({ gender: 'male' });
    expect(screen.queryByRole('group', { name: 'Pick your figure' })).not.toBeInTheDocument();
    expect(localStorage.getItem('gender')).toBe('male');
  });

  test('a failed save says so and can be tried again', async () => {
    notChosen();
    updateProfile.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ weight_unit: 'lb', gender: 'female' });
    renderCard();
    const tapFemale = async () => {
      const button = within(await picker()).getByRole('button', { name: 'Female' });
      await act(async () => { fireEvent.click(button); });
    };
    await tapFemale();
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your figure. Tap it to try again.");
    await tapFemale();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Pick your figure' })).not.toBeInTheDocument();
  });

  test('while the profile is not known it does not ask; a failed load can be retried', async () => {
    notChosen();
    getProfile.mockRejectedValueOnce(new Error('offline'));
    renderCard();
    expect(await rows()).toHaveLength(6);
    expect(screen.queryByRole('group', { name: 'Pick your figure' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await picker()).toBeInTheDocument();
  });
});

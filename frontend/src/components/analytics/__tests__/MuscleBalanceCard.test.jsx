// Muscle balance on Progress: six groups against the user's own usual, as a list with a decorative body map.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getMuscleBalance, getMuscleGroup, getProfile, updateProfile } from '../../../api';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn(), getMuscleGroup: jest.fn(() => new Promise(() => {})), getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const Workout = () => <h1>Workout {useParams().id}</h1>;
const renderCard = () => {
  window.history.replaceState(null, '', '/analytics');
  return render(
    <BrowserRouter>
        <NavigationProvider seed={false}>
          <PreferencesProvider>
            <Routes>
              <Route path="/analytics" element={<MuscleBalanceCard />} />
              <Route path="/workouts/:id" element={<Workout />} />
            </Routes>
          </PreferencesProvider>
        </NavigationProvider>
    </BrowserRouter>
  );
};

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

test('the near-tap on a figure is marked as a pointer aid around its group buttons', async () => {
  mockGroups(GROUPS);
  renderCard();
  await rows();
  const figures = [screen.getByRole('group', { name: 'Front' }), screen.getByRole('group', { name: 'Back' })];
  // An aid only on a figure with tappable groups; a figure without any gets no tap handler at all.
  figures.forEach((svg) => {
    const buttons = within(svg).queryAllByRole('button').length;
    if (buttons) expect(svg).toHaveAttribute('data-tap-aid');
    else expect(svg).not.toHaveAttribute('data-tap-aid');
  });
  expect(within(figures[0]).getAllByRole('button').length).toBeGreaterThan(0);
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

test('with little history a group shows its sets, without a comparison', async () => {
  mockGroups([group('chest', 'new', 1, null, '2026-12-15'), group('back', 'new', 4, null, '2026-12-15'), ...NEVER.slice(2)]);
  renderCard();
  const [chest, back] = await rows();
  expect(chest).toHaveTextContent('Chest 1 set');
  expect(back).toHaveTextContent('Back 4 sets');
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
  expect((await rows())[0]).toHaveTextContent('Chest Above');

  mockGroups([group('chest', 'usual', 9, 8, '2026-12-15'), ...GROUPS.slice(1)]);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('list', { name: 'Muscle groups' })).toBeInTheDocument(); // no flash while loading
  expect(await screen.findByRole('button', { name: 'Chest Usual' })).toBeInTheDocument();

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
    expect(getMuscleGroup).toHaveBeenCalledWith('chest', '2026-12-16');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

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

test('the map: each group one button, named as in the list; Enter opens its sheet', async () => {
  mockGroups(GROUPS);
  renderCard();
  await rows();
  const front = screen.getByRole('group', { name: 'Front' });
  const back = screen.getByRole('group', { name: 'Back' });
  expect(within(front).getByRole('button', { name: 'Chest, Above' })).toHaveAttribute('tabindex', '0');
  const named = [...within(front).queryAllByRole('button'), ...within(back).queryAllByRole('button')].map((b) => b.getAttribute('aria-label'));
  expect(new Set(named).size).toBe(named.length);
  fireEvent.keyDown(within(front).getByRole('button', { name: 'Legs, Less' }), { key: 'Enter' });
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});

test('the map: a click on a group button (screen reader, keyboard) picks that group', async () => {
  mockGroups(GROUPS);
  renderCard();
  await rows();
  getMuscleGroup.mockClear();
  fireEvent.click(within(screen.getByRole('group', { name: 'Front' })).getByRole('button', { name: 'Legs, Less' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(getMuscleGroup).toHaveBeenCalledTimes(1);
  expect(String(getMuscleGroup.mock.calls[0][0])).toMatch(/legs/i);
});

describe('the muscle group sheet', () => {
  const sheet = () => screen.queryByRole('dialog');
  beforeEach(() => {
    jest.useRealTimers();
    mockGroups(GROUPS);
    getMuscleGroup.mockResolvedValue({
      weeks: [], exercises: [], also_worked_by: [],
      last_trained: { workout_id: 7, workout_name: 'Push Day', workout_day: '2026-12-15' },
    });
  });

  const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
  const back = () => act(async () => { window.history.back(); await wait(); });
  const forward = () => act(async () => { window.history.forward(); await wait(); });

  test('left through its last workout link, it is open again on return', async () => {
    renderCard();
    fireEvent.click((await rows())[0]);
    fireEvent.click(await screen.findByRole('link', { name: /Push Day/ }));
    expect(await screen.findByRole('heading', { name: 'Workout 7' })).toBeInTheDocument();
    expect(sheet()).toBeNull();

    await back();
    expect(await screen.findByRole('link', { name: /Push Day/ })).toBeInTheDocument();
    expect(sheet()).toBeInTheDocument();
  });

  test('closed after coming back, it stays closed on the next visit and return', async () => {
    renderCard();
    fireEvent.click((await rows())[0]);
    fireEvent.click(await screen.findByRole('link', { name: /Push Day/ }));
    await screen.findByRole('heading', { name: 'Workout 7' });
    await back();
    await screen.findByRole('link', { name: /Push Day/ });
    fireEvent.keyDown(sheet(), { key: 'Escape' });
    await wait();
    expect(sheet()).toBeNull();

    await forward();
    expect(await screen.findByRole('heading', { name: 'Workout 7' })).toBeInTheDocument();
    await back();
    expect(await screen.findByRole('list', { name: 'Muscle groups' })).toBeInTheDocument();
    expect(sheet()).toBeNull();
  });
});

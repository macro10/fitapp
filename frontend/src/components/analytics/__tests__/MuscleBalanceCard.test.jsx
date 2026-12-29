// The Areas card's page states: loading, error, never trained, quiet refresh, and the figure to pick.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { BrowserRouter } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getMuscleBalance, getProfile, updateProfile } from '../../../api';
import { clearKept } from '../../../utils/keptPages';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn(), getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const renderCard = () => {
  window.history.replaceState(null, '', '/analytics');
  return render(
    <BrowserRouter>
        <NavigationProvider seed={false}>
          <PreferencesProvider>
            <MuscleBalanceCard />
          </PreferencesProvider>
        </NavigationProvider>
    </BrowserRouter>
  );
};

beforeEach(() => {
  clearKept();
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1));
  localStorage.setItem('gender', 'female');
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

const NAMES = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
const balance = (state, sets) => ({
  groups: NAMES.map((muscle_group) => (
    { muscle_group, state, recent_sets: sets, days_since: state === 'none' ? null : 2, level: 'normal', goal: 10, suggested: true }
  )),
  order: NAMES,
  next_area: 'chest',
});
const mockBalance = (state = 'usual', sets = 4) => getMuscleBalance.mockResolvedValue(balance(state, sets));
const rows = async () => within(await screen.findByRole('list', { name: 'Muscle groups' })).getAllByRole('button');

test('no strength workouts yet: a short invitation, no map or list', async () => {
  mockBalance('none', 0);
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
  mockBalance();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await rows()).toHaveLength(6);
});

test('after Retry the focus is on the heading, also when it fails again', async () => {
  getMuscleBalance.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  renderCard();
  const retry = async () => {
    const button = await screen.findByRole('button', { name: 'Retry' });
    button.focus();
    await act(async () => { fireEvent.click(button); });
  };
  await retry();
  expect(await screen.findByRole('heading', { name: 'Last 7 days' })).toHaveFocus();
  mockBalance();
  await retry();
  expect(await rows()).toHaveLength(6);
  expect(screen.getByRole('heading', { name: 'Last 7 days' })).toHaveFocus();
});

test('the loading block has the parts of the card, unseen, so it is as tall', async () => {
  mockBalance();
  const { container } = renderCard();
  const parts = () => ['li', '[data-text]', '[data-testid="body-map"]', 'a', 'button'].map((part) => container.querySelectorAll(part).length);
  const loading = screen.getByRole('status', { name: 'Loading muscle balance' });
  expect(within(loading).queryByRole('button')).not.toBeInTheDocument();
  const before = parts();
  await rows();
  expect(before).toEqual(parts());
  expect(document.activeElement).toBe(document.body);
});

test('reopened: it refreshes quietly, and a failed refresh keeps the list', async () => {
  mockBalance();
  renderCard();
  expect((await rows())[0]).toHaveAccessibleName('Chest, 4 of 10 sets, 2 days ago');

  mockBalance('usual', 9);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('list', { name: 'Muscle groups' })).toBeInTheDocument(); // no flash while loading
  expect(await screen.findByRole('button', { name: 'Chest, 9 of 10 sets, 2 days ago' })).toBeInTheDocument();

  getMuscleBalance.mockRejectedValueOnce(new Error('offline'));
  await act(async () => { fireEvent(document, new Event('visibilitychange')); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(await rows()).toHaveLength(6);
});

describe('the body figure', () => {
  const notChosen = () => {
    localStorage.removeItem('gender');
    getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
    mockBalance();
  };
  const picker = () => screen.findByRole('group', { name: 'Pick your figure' });
  const chest = (container) => container.querySelector('[data-group="chest"]').getAttribute('d');

  test('follows the gender, front and back, both halves of every muscle, without ids', async () => {
    mockBalance();
    const first = renderCard();
    await rows();
    expect(first.container.querySelectorAll('[data-testid="body-map"] svg')).toHaveLength(2);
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
    expect((await rows()).length).toBeGreaterThan(0);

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

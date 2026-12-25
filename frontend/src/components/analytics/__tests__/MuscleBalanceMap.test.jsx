// Taps on the Muscle balance card's body map open that muscle group's Area page.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getMuscleBalance, getProfile } from '../../../api';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn(), getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const Area = () => <h1>Area {useParams().group}</h1>;
const renderCard = () => {
  window.history.replaceState(null, '', '/analytics');
  return render(
    <BrowserRouter>
      <NavigationProvider seed={false}>
        <PreferencesProvider>
          <Routes>
            <Route path="/analytics" element={<MuscleBalanceCard />} />
            <Route path="/areas/:group" element={<Area />} />
          </Routes>
        </PreferencesProvider>
      </NavigationProvider>
    </BrowserRouter>
  );
};
// List rows only: the map's buttons are named "Legs, Above" too
const row = async (name) => within(await screen.findByRole('list', { name: 'Muscle groups' })).getByRole('button', { name: new RegExp(`^${name}`) });
const opened = (group) => screen.findByRole('heading', { name: `Area ${group}` });

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1));
  localStorage.setItem('gender', 'female');
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
  getMuscleBalance.mockResolvedValue({
    groups: ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'].map((muscle_group) => (
      { muscle_group, state: 'usual', recent_sets: 10, usual_sets: 8, last_trained: '2026-12-15', days_since: 1 }
    )),
  });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  delete document.elementFromPoint;
});

test('a list row opens its area page', async () => {
  renderCard();
  fireEvent.click(await row('Legs'));
  expect(await opened('legs')).toBeInTheDocument();
});

describe('a tap on the map', () => {
  // jsdom has no layout: `at(x, y)` says what is drawn there
  const tap = async (at) => {
    const { container } = renderCard();
    await row('Legs');
    document.elementFromPoint = (x, y) => container.querySelector(`[data-group="${at(x, y)}"]`);
    fireEvent.click(container.querySelector('svg'), { clientX: 100, clientY: 100 });
  };

  test('opens the area page of the group under it', async () => {
    await tap(() => 'arms');
    expect(await opened('arms')).toBeInTheDocument();
  });

  test('beside a muscle opens the nearest one', async () => {
    await tap((x) => (x >= 108 ? 'arms' : x <= 88 ? 'back' : 'none'));
    expect(await opened('arms')).toBeInTheDocument();
  });

  // Shoulders, arms and legs are drawn on both figures: a tap on the back one counts as much as on the front one.
  test.each(['back', 'shoulders', 'arms', 'legs'])('on the back figure opens %s', async (group) => {
    renderCard();
    await row('Legs');
    const back = screen.getByRole('group', { name: 'Back' });
    document.elementFromPoint = () => back.querySelector(`[data-group="${group}"]`);
    fireEvent.click(back, { clientX: 100, clientY: 100 });
    expect(await opened(group)).toBeInTheDocument();
  });

  test('each group is one button: the second drawing of a group is hidden from screen readers and the keyboard', async () => {
    renderCard();
    await row('Legs');
    const front = screen.getByRole('group', { name: 'Front' });
    const back = screen.getByRole('group', { name: 'Back' });
    // The front figure draws all six groups, so every group on the back one is a second drawing.
    const names = within(front).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(6);
    expect(within(back).queryAllByRole('button')).toHaveLength(0);
    expect(back.querySelectorAll('[tabindex]')).toHaveLength(0);
    ['back', 'shoulders', 'arms', 'legs'].forEach((group) => {
      const twin = back.querySelector(`[data-group="${group}"]`).closest('g[aria-hidden]');
      expect(twin).toHaveAttribute('aria-hidden', 'true');
      expect(twin).not.toHaveAttribute('tabindex');
      expect(twin).not.toHaveAttribute('role');
    });
  });

  test('far from any muscle does nothing', async () => {
    await tap((x) => (x >= 130 ? 'arms' : 'none'));
    expect(await row('Legs')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Area/ })).not.toBeInTheDocument();
  });
});

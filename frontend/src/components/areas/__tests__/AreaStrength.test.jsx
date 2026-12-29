import { fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import AreaPage from '../AreaPage';
import { getArea } from '../../../api';
import { NavigationProvider, useBack } from '../../../contexts/NavigationContext';

// the page waits for it; its own tests are in WeeklySets.test.jsx
const weekly_sets = { level: 'off', goal: null, met: null, weeks: [{ starts_on: '2026-12-10', ends_on: '2026-12-16', sets: 0 }] };

jest.mock('../../../api', () => ({ getArea: jest.fn() }));

const set = (weight, reps, workout_day) => ({
  weight, reps, workout_day, weight_unit: 'lb', uses_body_weight: false, body_weight_used: null, body_weight_used_unit: null,
});
const RANGES = ['1-3', '4-6', '7-9', '10-12', '13+'];
const lift = (exercise_id, name, status, then, now, change) => {
  const period = { then, now, change, sessions: 4, scale: 'weight', points: [
    { day: then.workout_day, set: 0, value: then.weight, record: false }, { day: now.workout_day, set: 1, value: now.weight, record: true }] };
  return {
    exercise_id, name, body_weight_share: null, status, sessions: 4, last_day: now.workout_day, best_set: now, sets: [then, now],
    best_by_reps: RANGES.map((reps) => ({ reps, set: reps === '1-3' ? now : null, record: reps === '1-3' })),
    periods: status === 'counted' ? { '3m': period, '6m': period, '1y': period } : null,
  };
};
const lifts = [
  lift(1, 'Incline Press', 'counted', set(100, 3, '2026-10-06'), set(95, 3, '2026-12-14'), -0.05),
  lift(5, 'Bench Press', 'counted', set(175, 3, '2026-10-05'), set(187.5, 3, '2026-12-15'), 0.0714),
  lift(7, 'Cable Fly', 'new', set(20, 12, '2026-12-01'), set(20, 12, '2026-12-01'), 0),
  lift(8, 'Chest Dip', 'older', set(45, 5, '2026-06-01'), set(45, 5, '2026-06-01'), 0),
];
const weeks = Array.from({ length: 8 }, (_, i) => ({ ends_on: `2026-12-0${i + 1}`, sets: i }));
const answer = { muscle_group: 'chest', state: 'usual', recent_sets: 4, usual_sets: 4, weeks,
  strength: { main_lift: { '3m': 5, '6m': 1, '1y': 5 }, lifts } };

const Exercise = () => <button type="button" onClick={useBack('/analytics')}>Leave exercise</button>;
const open = async () => {
  render(
    <MemoryRouter initialEntries={['/start']}>
      <NavigationProvider>
        <Routes>
          <Route path="/start" element={<Link to="/areas/chest">Go to chest</Link>} />
          <Route path="/areas/:group" element={<AreaPage />} />
          <Route path="/exercises/:id" element={<Exercise />} />
          <Route path="/analytics" element={<div>Progress page</div>} />
        </Routes>
      </NavigationProvider>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByText('Go to chest'));
};
const row = (name) => screen.findByRole('button', { name: new RegExp(`^${name},`) });

beforeEach(() => {
  getArea.mockReset();
  getArea.mockResolvedValue({ weekly_sets, ...answer });
  localStorage.clear();
  sessionStorage.clear();
});

test('opens on the main lift; a tap switches hero, chart and open row', async () => {
  await open();
  const hero = await screen.findByRole('region', { name: 'Bench Press' });
  expect(hero).toHaveTextContent('187.5 lb × 3');
  expect(hero).toHaveTextContent('up from 175 lb × 3 since Oct 5');
  expect(within(hero).getByRole('img', { name: /^Bench Press, last 3 months: from 175 lb × 3/ })).toBeInTheDocument();
  expect(await row('Bench Press')).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText(/^1 to 3 reps: 187.5 lb × 3, new record in the last 30 days$/)).toBeInTheDocument();

  fireEvent.click(await row('Incline Press'));
  expect(screen.getByRole('region', { name: 'Incline Press' })).toHaveTextContent('down from 100 lb × 3 since Oct 6');
  expect(await row('Bench Press')).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('link', { name: 'Open Incline Press' })).toHaveAttribute('href', '/exercises/1');
});

test('a new lift has no comparison; older lifts are folded', async () => {
  await open();
  fireEvent.click(await row('Cable Fly'));
  const hero = screen.getByRole('region', { name: 'Cable Fly' });
  expect(hero).toHaveTextContent('20 lb × 12');
  expect(hero).not.toHaveTextContent(/from|same/);
  expect(screen.queryByRole('button', { name: /^Chest Dip,/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Older (1)' }));
  expect(await row('Chest Dip')).toHaveTextContent('45 lb × 5');
});

test('another period keeps the lift; both are kept on return from the exercise page', async () => {
  await open();
  await row('Bench Press');
  fireEvent.click(screen.getByRole('radio', { name: 'last 6 months' }));
  expect(screen.getByRole('region', { name: 'Bench Press' })).toBeInTheDocument();
  fireEvent.click(await row('Incline Press'));
  fireEvent.click(screen.getByRole('link', { name: 'Open Incline Press' }));
  fireEvent.click(await screen.findByText('Leave exercise'));
  expect(await screen.findByRole('region', { name: 'Incline Press' })).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'last 6 months' })).toBeChecked();
});

test('a chip replaces the page: one back step returns to where the user came from', async () => {
  await open();
  await row('Bench Press');
  fireEvent.click(screen.getByRole('button', { name: 'legs' }));
  await screen.findByRole('heading', { level: 1, name: 'Legs' });
  expect(getArea).toHaveBeenLastCalledWith('legs', expect.any(String));
  await row('Bench Press');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByText('Go to chest')).toBeInTheDocument();
});

test('an answer kept from before `strength` existed waits for the new one', async () => {
  const { strength, ...old } = answer;
  getArea.mockResolvedValue({ weekly_sets, ...old });
  await open();
  await screen.findByRole('heading', { level: 1, name: 'Chest' });
  expect(await screen.findByRole('status')).toHaveTextContent('Loading');
});

test('the hero and its chart use the same short name as the list', async () => {
  const named = lifts.map((l) => (l.exercise_id === 5 ? { ...l, name: 'Barbell Bench Press - Medium Grip' }
    : l.exercise_id === 1 ? { ...l, name: 'Dumbbell Bench Press' } : l));
  getArea.mockResolvedValue({ weekly_sets, ...answer, strength: { ...answer.strength, lifts: named } });
  await open();
  const hero = await screen.findByRole('region', { name: 'Barbell Bench Press' });
  expect(within(hero).getByRole('img', { name: /^Barbell Bench Press, last 3 months/ })).toBeInTheDocument();
  expect(await row('Barbell Bench Press')).toBeInTheDocument();
});

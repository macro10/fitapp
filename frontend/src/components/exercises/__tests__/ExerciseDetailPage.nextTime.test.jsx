import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ExerciseDetailPage from '../ExerciseDetailPage';
import { getExerciseHistory, getExerciseRecords } from '../../../api';

// dates are worded against today's year
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 12)));
afterEach(() => jest.useRealTimers());

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});

jest.mock('../../../api', () => ({ getExerciseRecords: jest.fn(), getExerciseHistory: jest.fn() }));
let mockUnit = 'lb';
jest.mock('../../../contexts/PreferencesContext', () => ({ useWeightUnit: () => mockUnit }));
const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength' };
const run = { id: 7, name: 'Running', muscle_group: 'legs', category: 'cardio' };
const dip = { id: 4, name: 'Parallel Bar Dip', muscle_group: 'chest', category: 'strength', body_weight_share: 100 };
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: { 1: bench, 7: run, 4: dip }, loadExercises: () => Promise.resolve() }),
}));

const day = { date: '2026-11-28T18:00:00Z', workout_day: '2026-11-28' };
const records = (value = 177) => ({
  best_e1rm: { value, unit: 'lb', set: { weight: 140, reps: 8, weight_unit: 'lb' }, workout_id: 30, ...day },
  prs: [],
  series: [{ workout_id: 30, ...day, value }],
  series_unit: 'lb',
});
const session = (reps, weights, extra = {}) => ({ id: 300, workout_id: 30, ...day, sets: reps.length, reps_per_set: reps, weights_per_set: weights, weight_unit: 'lb', ...extra });
const older = { id: 200, workout_id: 20, date: '2026-11-20T18:00:00Z', workout_day: '2026-11-20', sets: 1, reps_per_set: [12], weights_per_set: [135], weight_unit: 'lb' };

const open = async (id, recs, sessions) => {
  getExerciseRecords.mockResolvedValue(recs);
  getExerciseHistory.mockResolvedValue(sessions);
  render(
    <MemoryRouter initialEntries={['/prev', `/exercises/${id}`]} initialIndex={1}>
      <Routes>
        <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
  await screen.findByRole('main');
  await screen.findAllByText(/./);
};
const card = () => screen.findByRole('region', { name: 'Next time' });
const pills = (region) => within(region).getAllByTestId('set-pill').map((p) => p.textContent);

beforeEach(() => { mockUnit = 'lb'; jest.clearAllMocks(); });

describe('exercise detail: Next time card', () => {
  test('shows the last session, its date and the target, and opens that workout', async () => {
    await open(1, records(), [session([8, 8, 7], [140, 140, 140]), older]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('9 × 140 lb');
    expect(within(region).getByText('Next time')).toBeInTheDocument();
    const bar = within(region).getByRole('img', { name: '8 of 6-12 reps · add weight at 12' });
    expect([...bar.querySelectorAll('[data-step]')].map((s) => s.dataset.step))
      .toEqual(['filled', 'filled', 'filled', 'target', 'empty', 'empty', 'empty']);
    expect(within(bar).getByText('6 reps')).toBeInTheDocument();
    expect(within(bar).getByText('12, then more weight')).toBeInTheDocument();
    expect(within(region).getByText('Nov 28')).toBeInTheDocument();
    expect(pills(region)).toEqual(['8', '8', '7']);
    expect(within(region).getByRole('list', { name: 'Sets last time' })).toBeInTheDocument();
    // each fact once: no "Try", no sentence, no repeat of the target's weight
    expect(region).not.toHaveTextContent(/Try|of 6-12|@/);
    expect(region.textContent.match(/140/g)).toHaveLength(1);
    expect(within(region).getByRole('link', { name: /next time/i })).toHaveAttribute('href', '/workouts/30');
    expect(region.querySelector('[data-chevron]')).not.toBeNull();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('9 × 140');
  });

  test('sits above Recent sessions and the More card (goal-scopes 02: the one action, right after the evidence)', async () => {
    await open(1, records(), [session([8], [140])]);
    const region = await card();
    const after = (el) => region.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(after(screen.getByRole('list', { name: 'Recent sessions' }))).toBeTruthy();
    expect(after(screen.getByRole('region', { name: 'More' }))).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Current bests' })).not.toBeInTheDocument();
  });

  test('top of the range: more weight, back to 6', async () => {
    await open(1, records(), [session([12, 10], [140, 140])]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('6 × 150 lb');
    const bar = within(region).getByRole('img', { name: 'Top of the range: more weight, back to 6' });
    expect(bar.querySelectorAll('[data-step="filled"]')).toHaveLength(7);
    // the session's one weight differs from the target's: once beside the date, not on each pill
    expect(within(region).getByText(/^Nov 28 · 140\slb$/)).toBeInTheDocument();
    expect(pills(region)).toEqual(['12', '10']);
  });

  test('mixed weights: a pill names its weight only where it differs from the target', async () => {
    await open(1, records(), [session([11, 12], [50, 45])]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('12 × 50 lb');
    expect(pills(region)).toEqual(['11', '12 @ 45\u00a0lb']);
  });

  test('under 6 reps: nothing filled, the bar still says where the set sits', async () => {
    await open(1, records(), [session([4], [140])]);
    const bar = within(await card()).getByRole('img', { name: 'Under 6-12 reps · one more rep' });
    expect(bar.querySelectorAll('[data-step="filled"]')).toHaveLength(0);
  });

  test('a kg session with the lb preference stays in kg: sets and target', async () => {
    await open(1, records(), [session([8], [60], { weight_unit: 'kg' })]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('9 × 60 kg');
    expect(pills(region)).toEqual(['8']);
    expect(region).not.toHaveTextContent(/lb/);
  });

  test('a lb session with the kg preference stays in lb: sets and target', async () => {
    mockUnit = 'kg';
    await open(1, records(), [session([8], [135])]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('9 × 135 lb');
    expect(pills(region)).toEqual(['8']);
    expect(region).not.toHaveTextContent(/kg/);
  });

  test('the exercise twice in the last workout: all its sets, top set across both rows', async () => {
    await open(1, records(), [session([8], [140], { id: 301 }), session([6, 6], [150, 150]), older]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('7 × 150 lb');
    expect(pills(region)).toEqual(['6', '6', '8 @ 140\u00a0lb']);
    expect(region).not.toHaveTextContent(/135/);
  });

  test('bodyweight without added weight: one more rep', async () => {
    await open(4, records(), [session([10, 9], [0, 0], { body_weight_used: 180, body_weight_used_unit: 'lb' })]);
    const region = await card();
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent('11 × BW');
    const bar = within(region).getByRole('img', { name: 'One more rep than last time' });
    expect(within(bar).getByText('12 reps')).toBeInTheDocument();
    expect(pills(region)).toEqual(['10', '9']);
  });

  test('no card for cardio, for a never-done exercise, or when the last session has no countable set', async () => {
    await open(7, { best_e1rm: null, prs: [], series: [{ workout_id: 30, ...day, value: 5 }], series_unit: 'km' },
      [{ id: 300, workout_id: 30, ...day, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 1800, distance: '5.00', distance_unit: 'km' }]);
    await screen.findByText(/recent sessions/i);
    expect(screen.queryByRole('region', { name: 'Next time' })).toBeNull();
  });

  test('never done: no card', async () => {
    await open(1, { best_e1rm: null, prs: [], series: [], series_unit: 'lb' }, []);
    await screen.findByText(/no sessions yet/i);
    expect(screen.queryByRole('region', { name: 'Next time' })).toBeNull();
  });

  test('last session without a countable set: no card, even with older sessions', async () => {
    await open(1, records(), [session([], []), older]);
    await screen.findByText(/recent sessions/i);
    expect(screen.queryByRole('region', { name: 'Next time' })).toBeNull();
  });

  test('the target never breaks inside a value: lead and value + unit are each unbreakable, the size stops at the screen width', async () => {
    await open(1, records(), [session([12], [950])]);
    const region = await card();
    const value = within(region).getByTestId('next-time-value');
    expect(value.textContent).toMatch(/^1,?000\u00a0lb$/);
    expect(value).toHaveClass('whitespace-nowrap');
    const lead = value.previousElementSibling;
    expect(lead).toHaveTextContent('6 ×');
    expect(lead).toHaveClass('whitespace-nowrap');
    expect(value.parentElement.className).toMatch(/text-\[min\(1\.75rem,[\d.]+vw\)\]/);
    expect(within(region).getByRole('heading', { level: 2 })).toHaveTextContent(/6 × 1,?000 lb/);
  });

  test('bodyweight without added weight: "BW" alone is the value', async () => {
    await open(4, records(), [session([10], [0])]);
    const value = within(await card()).getByTestId('next-time-value');
    expect(value.textContent).toBe('BW');
    expect(value.previousElementSibling).toHaveTextContent('11 ×');
  });

  test('a row of the last workout without sets adds no pill', async () => {
    await open(1, records(), [session([8], [140]), session([], [], { id: 301 })]);
    expect(pills(await card())).toEqual(['8']);
  });

  test('bodyweight with added weight wraps between "BW +" and the weight, never inside it', async () => {
    await open(4, records(), [session([8], [25])]);
    const value = within(await card()).getByTestId('next-time-value');
    const pieces = [...value.parentElement.children];
    expect(pieces.map((p) => p.textContent)).toEqual(['9 ×', 'BW +', '25\u00a0lb']);
    pieces.forEach((p) => expect(p).toHaveClass('whitespace-nowrap'));
  });
});

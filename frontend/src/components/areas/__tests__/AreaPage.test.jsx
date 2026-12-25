import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import AreaPage from '../AreaPage';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getArea } from '../../../api';
import { START_WORKOUT_PATH } from '../../ui/BottomNav';
import { newDraft, saveDraft } from '../../../utils/workoutDrafts';

jest.mock('../../../api', () => ({ getArea: jest.fn() }));

const weeks = Array.from({ length: 8 }, (_, i) => ({ ends_on: `2026-12-${String(i + 1).padStart(2, '0')}`, sets: i }));
const legs = { muscle_group: 'legs', state: 'less', recent_sets: 1, usual_sets: 4, weeks };

const Selector = () => <div>Selector {useLocation().search}</div>;

const open = (path = '/areas/legs') => render(
  <MemoryRouter initialEntries={[path]}>
    <NavigationProvider>
      <Routes>
        <Route path="/areas/:group" element={<AreaPage />} />
        <Route path="/analytics" element={<div>Progress page</div>} />
        <Route path={START_WORKOUT_PATH} element={<Selector />} />
      </Routes>
    </NavigationProvider>
  </MemoryRouter>
);

// Kept data is cleared after each test by setupTests
// A draft saved by one test must not turn the next test's button into "Add … exercises"
beforeEach(() => {
  getArea.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

test('the verdict is the only h1: the top bar title is not a heading then', async () => {
  getArea.mockResolvedValue(legs);
  open();
  // While loading there is no verdict yet, so the title names the page
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('legs');
  await screen.findByRole('heading', { level: 1, name: 'Less than your usual' });
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});

test('shows the verdict and the sets behind it', async () => {
  getArea.mockResolvedValue(legs);
  open();
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  expect(await screen.findByRole('heading', { level: 1, name: 'Less than your usual' })).toBeInTheDocument();
  expect(screen.getByText('1 set in the last 7 days · you usually do 4')).toBeInTheDocument();
  expect(screen.getByText('legs')).toBeInTheDocument();
  expect(getArea).toHaveBeenCalledWith('legs', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
});

test('a failed load can be retried', async () => {
  getArea.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ...legs, state: 'new', usual_sets: null });
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load this area");
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Just getting started' })).toBeInTheDocument();
  expect(screen.getByText('1 set in the last 7 days')).toBeInTheDocument();
});

test('an unknown area goes to Progress without asking the server', async () => {
  open('/areas/neck');
  expect(await screen.findByText('Progress page')).toBeInTheDocument();
  expect(getArea).not.toHaveBeenCalled();
});

test('charts the sets of the last 8 weeks against the usual, as one read-only picture', async () => {
  getArea.mockResolvedValue(legs);
  open();
  const chart = await screen.findByRole('img', {
    name: 'Sets per week for the last 8 weeks, oldest first: 0, 1, 2, 3, 4, 5, 6. Last 7 days: 7. Your usual is 4.',
  });
  expect(screen.getByText('Sets per week')).toBeInTheDocument();
  expect(screen.getByText('last 8 weeks')).toBeInTheDocument();
  expect(chart.querySelectorAll('[data-bar]')).toHaveLength(8);
  expect(chart.querySelectorAll('[data-bar="last"]')).toHaveLength(1);
  expect(chart).toHaveTextContent('usual 4');
  expect(chart).toHaveTextContent('Dec 1');
  expect(chart).toHaveTextContent('Dec 4');
  expect(chart).toHaveTextContent('Last 7 days');
  expect(chart.querySelector('a, button, [tabindex]')).toBeNull();
});

test('no usual line before there is a usual', async () => {
  getArea.mockResolvedValue({ ...legs, state: 'new', usual_sets: null });
  open();
  const chart = await screen.findByRole('img', { name: /^Sets per week for the last 8 weeks.*Last 7 days: 7\.$/ });
  expect(chart).not.toHaveTextContent('usual');
});

test.each(['less', 'none'])('offers to start a workout when the area is %s', async (state) => {
  getArea.mockResolvedValue({ ...legs, state });
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Start a legs workout' }));
  expect(await screen.findByText('Selector ?group=legs')).toBeInTheDocument();
});

test('adds to the workout in progress instead, like the resume bar', async () => {
  const draft = newDraft();
  saveDraft({ ...draft, exercises: [{ id: 'x', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100], weight_unit: 'lb' }] });
  getArea.mockResolvedValue(legs);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add legs exercises' }));
  expect(await screen.findByText(`Selector ?draft=${draft.id}&group=legs`)).toBeInTheDocument();
});

test.each(['above', 'usual', 'resting', 'new'])('no start button when the area is %s', async (state) => {
  getArea.mockResolvedValue({ ...legs, state });
  open();
  await screen.findByRole('heading', { level: 1 });
  expect(screen.queryByRole('button', { name: /workout|exercises/ })).toBeNull();
});

test('a brand-new user: not trained yet, empty bars without numbers, and the Start button', async () => {
  getArea.mockResolvedValue({
    muscle_group: 'legs', state: 'none', recent_sets: 0, usual_sets: null,
    weeks: weeks.map((week) => ({ ...week, sets: 0 })),
  });
  open();
  expect(await screen.findByRole('heading', { level: 1, name: 'Not trained yet' })).toBeInTheDocument();
  expect(screen.getByText('0 sets in the last 7 days')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start a legs workout' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /^Sets per week/ })).toBeInTheDocument();
  expect(screen.queryByText('0')).not.toBeInTheDocument();
  expect(screen.queryByText(/usual/)).not.toBeInTheDocument();
});

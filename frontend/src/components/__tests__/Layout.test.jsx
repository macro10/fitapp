import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import Layout from '../Layout';
import { newDraft, saveDraft, deleteDraft } from '../../utils/workoutDrafts';

const pe = (id) => ({ id, exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100] });

function Logger() {
  const { draftId } = useParams();
  return <div>logger:{draftId}</div>;
}

const renderAt = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<div>home page</div>} />
          <Route path="analytics" element={<div>progress page</div>} />
          <Route path="friends" element={<div>friends page</div>} />
        </Route>
        <Route path="/log/:draftId" element={<Logger />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  localStorage.clear();
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-05T12:00:00Z'));
});
afterEach(() => jest.useRealTimers());

const startedAgo = (id, ms, extra = {}) =>
  saveDraft({ ...newDraft(id, new Date(Date.now() - ms)), exercises: [pe('x')], ...extra });

test('no resume bar without drafts, or with only empty drafts', () => {
  saveDraft(newDraft('empty'));
  renderAt('/');
  expect(screen.getByText('home page')).toBeInTheDocument();
  expect(screen.queryByTestId('resume-bar')).not.toBeInTheDocument();
});

test.each([['/', 'home page'], ['/analytics', 'progress page']])(
  'resume bar on %s shows the draft name and live elapsed time',
  (path, page) => {
    startedAgo('d1', 23 * 60 * 1000 + 14 * 1000, { name: 'Chest Workout', isCustomName: true });
    renderAt(path);
    expect(screen.getByText(page)).toBeInTheDocument();
    const bar = screen.getByTestId('resume-bar');
    expect(bar).toHaveTextContent('Chest Workout');
    expect(bar).toHaveTextContent('23:14');
    expect(bar).toHaveTextContent('Resume');
    act(() => { jest.advanceTimersByTime(2000); });
    expect(bar).toHaveTextContent('23:16');
  }
);

test('shows the most recently updated draft and resumes into it', () => {
  saveDraft(
    { ...newDraft('older', new Date('2026-12-05T10:00:00Z')), name: 'Leg Day', isCustomName: true, exercises: [pe('a')] },
    new Date('2026-12-05T11:59:00Z')
  );
  saveDraft(
    { ...newDraft('newer', new Date('2026-12-05T11:00:00Z')), name: 'Arm Day', isCustomName: true, exercises: [pe('b')] },
    new Date('2026-12-05T11:30:00Z')
  );
  renderAt('/');
  const bar = screen.getByRole('button', { name: 'Resume Leg Day' });
  fireEvent.click(bar);
  expect(screen.getByText('logger:older')).toBeInTheDocument();
});

test('bar disappears as soon as the draft is deleted', () => {
  startedAgo('d1', 60000);
  renderAt('/');
  expect(screen.getByTestId('resume-bar')).toBeInTheDocument();
  act(() => { deleteDraft('d1'); });
  expect(screen.queryByTestId('resume-bar')).not.toBeInTheDocument();
});

test('a draft left for over a day shows its age instead of a huge clock', () => {
  startedAgo('d1', 2 * 24 * 60 * 60 * 1000 + 5000, { name: 'Old', isCustomName: true });
  renderAt('/');
  expect(screen.getByTestId('resume-bar')).toHaveTextContent('2d');
});

test('bottom nav has Home, Progress and Friends tabs; Friends opens the friends page', () => {
  renderAt('/');
  const nav = screen.getByRole('navigation');
  const links = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
  expect(links).toEqual(['Home', 'Progress', 'Friends']);
  fireEvent.click(screen.getByRole('link', { name: 'Friends' }));
  expect(screen.getByText('friends page')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Friends' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
});

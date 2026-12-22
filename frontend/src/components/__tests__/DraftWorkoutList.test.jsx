import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import DraftWorkoutList from '../DraftWorkoutList';
import { newDraft, saveDraft, getDraft, LEGACY_WORKOUT_KEY } from '../../utils/workoutDrafts';

const ex = (id) => ({ id, exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100] });

const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<DraftWorkoutList />} />
        <Route path="/log/:draftId" element={<LoggerProbe />} />
      </Routes>
    </MemoryRouter>
  );

function LoggerProbe() {
  const { draftId } = useParams();
  return <div>logger page {draftId}</div>;
}

beforeEach(() => localStorage.clear());

test('shows no cards when there are no drafts or only empty ones', () => {
  saveDraft(newDraft('empty'));
  renderHome();
  expect(screen.queryByTestId('draft-card')).not.toBeInTheDocument();
  expect(getDraft('empty')).toBeNull();
});

test('newest draft is a Resume banner; the rest collapse under "N more drafts"', () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-02T10:23:00Z'));
  saveDraft({ ...newDraft('old', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] });
  saveDraft({ ...newDraft('mid', new Date('2026-12-01T12:00:00Z')), name: 'Back Workout', exercises: [ex('d')] });
  saveDraft({
    ...newDraft('new', new Date('2026-12-02T10:00:00Z')),
    name: 'Chest Workout',
    exercises: [ex('b'), ex('c')],
    current: { exercise: { id: 9 }, sets: [{ id: 's', reps: 5, weight: 5 }], step: 2 },
  });
  renderHome();
  const cards = screen.getAllByTestId('draft-card');
  expect(cards).toHaveLength(1);
  expect(within(cards[0]).getByRole('link', { name: /resume chest workout/i })).toHaveTextContent('Resume Chest Workout · 23m');
  expect(within(cards[0]).getByText(/3 exercises/)).toBeInTheDocument();
  expect(screen.queryByText('Leg Workout')).not.toBeInTheDocument();

  const toggle = screen.getByRole('button', { name: /2 more drafts/i });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const all = screen.getAllByTestId('draft-card');
  expect(all).toHaveLength(3);
  expect(within(all[1]).getByText('Back Workout')).toBeInTheDocument();
  expect(within(all[2]).getByText('Leg Workout')).toBeInTheDocument();
  jest.useRealTimers();
});

test('the banner is the most recently updated draft (same one as the resume bar)', () => {
  saveDraft({ ...newDraft('a', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] }, new Date('2026-12-01T11:59:00Z'));
  saveDraft({ ...newDraft('b', new Date('2026-12-01T11:00:00Z')), name: 'Back Workout', exercises: [ex('b')] }, new Date('2026-12-01T11:30:00Z'));
  renderHome();
  expect(screen.getByRole('link', { name: /resume leg workout/i })).toBeInTheDocument();
});

test('an extra (collapsed) draft is resumable once expanded', () => {
  saveDraft({ ...newDraft('a', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] });
  saveDraft({ ...newDraft('b', new Date('2026-12-02T10:00:00Z')), name: 'Chest Workout', exercises: [ex('b')] });
  renderHome();
  fireEvent.click(screen.getByRole('button', { name: /1 more draft/i }));
  fireEvent.click(screen.getByRole('link', { name: /resume leg workout/i }));
  expect(screen.getByText('logger page a')).toBeInTheDocument();
});

test('a custom-named draft with no exercises still shows', () => {
  saveDraft({ ...newDraft('n'), name: 'Push', isCustomName: true });
  renderHome();
  expect(screen.getByText('Push')).toBeInTheDocument();
});

test('migrated legacy draft shows as a card', () => {
  localStorage.setItem(LEGACY_WORKOUT_KEY, JSON.stringify({ exercises: [ex('a')], name: 'Back Workout', isCustomName: false }));
  renderHome();
  expect(screen.getByText('Back Workout')).toBeInTheDocument();
});

test('tapping a card opens that draft in the logger', () => {
  saveDraft({ ...newDraft('abc'), name: 'Leg Workout', exercises: [ex('a')] });
  renderHome();
  expect(screen.getByRole('link', { name: /resume leg workout/i })).toHaveAttribute('href', '/log/abc');
  fireEvent.click(screen.getByRole('link', { name: /resume leg workout/i }));
  expect(screen.getByText('logger page abc')).toBeInTheDocument();
});

test('delete via ⋯ asks for in-app confirmation and removes only that draft', () => {
  const confirmSpy = jest.spyOn(window, 'confirm');
  saveDraft({ ...newDraft('a', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] });
  saveDraft({ ...newDraft('b', new Date('2026-12-02T10:00:00Z')), name: 'Chest Workout', exercises: [ex('b')] });
  renderHome();

  fireEvent.click(screen.getByRole('button', { name: /1 more draft/i }));
  const openDelete = () => {
    fireEvent.click(screen.getByRole('button', { name: /more actions for leg workout/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /delete draft/i }));
  };
  openDelete();
  const dialog = screen.getByRole('alertdialog');
  // destructive above, safe action bottom-most
  expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['Delete', 'Keep']);
  // Keep = no-op
  fireEvent.click(within(dialog).getByRole('button', { name: /keep/i }));
  expect(getDraft('a')).not.toBeNull();

  openDelete();
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^delete$/i }));

  expect(getDraft('a')).toBeNull();
  expect(getDraft('b')).not.toBeNull();
  expect(screen.queryByText('Leg Workout')).not.toBeInTheDocument();
  expect(screen.getByText('Chest Workout')).toBeInTheDocument();
  expect(confirmSpy).not.toHaveBeenCalled();
  confirmSpy.mockRestore();
});

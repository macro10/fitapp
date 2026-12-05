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

test('shows non-empty drafts newest first, marked In progress, with name and exercise count', () => {
  saveDraft({ ...newDraft('old', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] });
  saveDraft({
    ...newDraft('new', new Date('2026-12-02T10:00:00Z')),
    name: 'Chest Workout',
    exercises: [ex('b'), ex('c')],
    current: { exercise: { id: 9 }, sets: [{ id: 's', reps: 5, weight: 5 }], step: 2 },
  });
  renderHome();
  const cards = screen.getAllByTestId('draft-card');
  expect(cards).toHaveLength(2);
  expect(within(cards[0]).getByText('Chest Workout')).toBeInTheDocument();
  expect(within(cards[0]).getByText('3')).toBeInTheDocument();
  expect(within(cards[0]).getByText('In progress')).toBeInTheDocument();
  expect(within(cards[0]).getByText(/Started Dec 2/)).toBeInTheDocument();
  expect(within(cards[1]).getByText('Leg Workout')).toBeInTheDocument();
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
  fireEvent.click(screen.getByRole('button', { name: /resume leg workout/i }));
  expect(screen.getByText('logger page abc')).toBeInTheDocument();
});

test('delete asks for in-app confirmation and removes only that draft', () => {
  const confirmSpy = jest.spyOn(window, 'confirm');
  saveDraft({ ...newDraft('a', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] });
  saveDraft({ ...newDraft('b', new Date('2026-12-02T10:00:00Z')), name: 'Chest Workout', exercises: [ex('b')] });
  renderHome();

  fireEvent.click(screen.getByRole('button', { name: /delete in-progress leg workout/i }));
  const dialog = screen.getByRole('alertdialog');
  // destructive above, safe action bottom-most
  expect(within(dialog).getAllByRole('button').map((b) => b.textContent)).toEqual(['Delete', 'Keep']);
  // Keep = no-op
  fireEvent.click(within(dialog).getByRole('button', { name: /keep/i }));
  expect(getDraft('a')).not.toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /delete in-progress leg workout/i }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^delete$/i }));

  expect(getDraft('a')).toBeNull();
  expect(getDraft('b')).not.toBeNull();
  expect(screen.queryByText('Leg Workout')).not.toBeInTheDocument();
  expect(screen.getByText('Chest Workout')).toBeInTheDocument();
  expect(confirmSpy).not.toHaveBeenCalled();
  confirmSpy.mockRestore();
});

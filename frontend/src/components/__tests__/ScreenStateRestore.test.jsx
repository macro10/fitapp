import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../contexts/NavigationContext';
import { ExerciseList } from '../analytics/cards/MuscleGroupSheet';
import { SessionHistory } from '../ui/session-history';
import DraftWorkoutList from '../DraftWorkoutList';
import { newDraft, saveDraft } from '../../utils/workoutDrafts';
import { afterSlide, endSlide, slidePage } from '../../utils/pageMotion';

let nav;
function Probe() {
  nav = useNav();
  return null;
}
const renderAt = (element) =>
  render(
    <MemoryRouter initialEntries={['/a']}>
      <NavigationProvider seed={false}>
        <Probe />
        <Routes>
          <Route path="/a" element={element} />
          <Route path="*" element={null} />
        </Routes>
      </NavigationProvider>
    </MemoryRouter>
  );
// to a child screen and back
const away = async () => {
  await act(async () => nav.go('/b'));
  await act(async () => nav.back({ slide: false }));
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  window.scrollTo = jest.fn();
});

describe('muscle group lists', () => {
  const Row = ({ exercise }) => <span>{exercise.name}</span>;
  const list = (prefix) => Array.from({ length: 5 }, (_, i) => ({ exercise_id: i + 1, name: `${prefix} ${i}` }));
  const Group = ({ group }) => (
    <section aria-label={group}>
      <ExerciseList group={group} title="Exercises" exercises={list('ex')} first={2} Row={Row} />
      <ExerciseList group={group} title="Also worked by" exercises={list('also')} first={2} Row={Row} />
    </section>
  );
  const expanded = (group) =>
    within(screen.getByRole('region', { name: group })).getAllByRole('button').map((b) => b.getAttribute('aria-expanded'));

  it('expanding one list leaves the other list and the other group alone, and survives back', async () => {
    renderAt(<><Group group="chest" /><Group group="back" /></>);
    fireEvent.click(within(screen.getByRole('region', { name: 'chest' })).getAllByRole('button', { name: 'Show more' })[0]);
    expect(expanded('chest')).toEqual(['true', 'false']);
    expect(expanded('back')).toEqual(['false', 'false']);
    await away();
    expect(expanded('chest')).toEqual(['true', 'false']);
    expect(expanded('back')).toEqual(['false', 'false']);
  });
});

it('the session history metric switch comes back as chosen', async () => {
  const metrics = [
    { key: 'w', label: 'Weight', unit: 'lb', formatValue: (v) => `${v} lb` },
    { key: 'r', label: 'Reps', unit: 'reps', formatValue: (v) => `${v} reps` },
  ];
  const rows = [
    { id: 1, date: '2026-12-01', metrics: { w: 100, r: 5 } },
    { id: 2, date: '2026-11-28', metrics: { w: 90, r: 6 } },
  ];
  renderAt(<SessionHistory label="Recent sessions" rows={rows} metrics={metrics} />);
  fireEvent.click(screen.getByRole('radio', { name: /reps/i }));
  expect(screen.getByRole('radio', { name: /reps/i })).toHaveAttribute('aria-checked', 'true');
  await away();
  expect(screen.getByRole('radio', { name: /reps/i })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByRole('radio', { name: /weight/i })).toHaveAttribute('aria-checked', 'false');
});

it('"N more drafts" comes back expanded', async () => {
  const ex = (id) => ({ id, exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100] });
  saveDraft({ ...newDraft('old', new Date('2026-12-01T10:00:00Z')), name: 'Leg Workout', exercises: [ex('a')] });
  saveDraft({ ...newDraft('mid', new Date('2026-12-01T12:00:00Z')), name: 'Back Workout', exercises: [ex('b')] });
  saveDraft({ ...newDraft('new', new Date('2026-12-02T10:00:00Z')), name: 'Chest Workout', exercises: [ex('c')] });
  renderAt(<DraftWorkoutList />);
  fireEvent.click(screen.getByRole('button', { name: /2 more drafts/i }));
  await away();
  expect(screen.getByRole('button', { name: /2 more drafts/i })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getAllByTestId('draft-card')).toHaveLength(3);
});

describe('afterSlide', () => {
  afterEach(() => {
    endSlide();
    delete document.startViewTransition;
  });

  it('runs at once when no slide is under way', () => {
    const callback = jest.fn();
    afterSlide(callback);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('waits for the slide to end; a cancelled one never runs', () => {
    document.startViewTransition = jest.fn((update) => {
      update();
      return { ready: Promise.resolve(), finished: new Promise(() => {}), skipTransition: jest.fn() };
    });
    slidePage('forward', jest.fn());
    const callback = jest.fn();
    const cancelled = jest.fn();
    afterSlide(callback);
    afterSlide(cancelled)();
    expect(callback).not.toHaveBeenCalled();
    endSlide();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});

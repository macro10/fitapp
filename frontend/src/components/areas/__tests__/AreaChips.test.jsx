import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { AreaChips, trainedAreas } from '../AreaChips';

const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest', category: 'strength' };
const fly = { id: 2, name: 'Cable Fly', muscle_group: 'chest', category: 'strength' };
const squat = { id: 3, name: 'Squat', muscle_group: 'legs', category: 'strength' };
const running = { id: 4, name: 'Running', muscle_group: 'core', category: 'cardio' };
const row = { id: 5, name: 'Row', muscle_group: 'back', category: 'strength' };
const lifted = (id, exercise) => ({ id, exercise, sets: 1, reps_per_set: [8], weights_per_set: [100] });
const cardio = { id: 9, exercise: running, sets: 0, reps_per_set: [], weights_per_set: [], duration_sec: 600 };

const show = (workout, exerciseMap) => render(
  <MemoryRouter><NavigationProvider seed={false}><AreaChips workout={workout} exerciseMap={exerciseMap} /></NavigationProvider></MemoryRouter>
);

test('the distinct muscle groups of the strength exercises, in area order', () => {
  const workout = { performed_exercises: [lifted(1, squat), lifted(2, fly), cardio, lifted(3, bench), lifted(4, 5)] };
  expect(trainedAreas(workout, { 5: row })).toEqual(['chest', 'back', 'legs']);
});

test('each chip is a link to its Area page, named "Chest area"', () => {
  show({ performed_exercises: [lifted(1, squat), lifted(2, bench)] });
  const chips = screen.getAllByRole('link');
  expect(chips.map((chip) => chip.textContent)).toEqual(['Chest', 'Legs']);
  expect(chips.map((chip) => chip.getAttribute('href'))).toEqual(['/areas/chest', '/areas/legs']);
  expect(screen.getByRole('link', { name: 'Chest area' })).toHaveClass('min-h-[44px]');
});

test('nothing for a cardio-only workout, or one without exercises', () => {
  const { container } = show({ performed_exercises: [cardio] });
  expect(container).toBeEmptyDOMElement();
  expect(trainedAreas({}, {})).toEqual([]);
});

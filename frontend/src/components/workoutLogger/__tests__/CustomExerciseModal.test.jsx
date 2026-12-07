import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import CustomExerciseModal from '../CustomExerciseModal';

const renderSheet = (props = {}) =>
  render(<CustomExerciseModal open onClose={() => {}} onCreate={() => {}} {...props} />);

test('no muscle group is selected until the user picks one', () => {
  renderSheet({ initialName: 'Zercher Squat' });
  const group = screen.getByRole('radiogroup', { name: /muscle group/i });
  const options = within(group).getAllByRole('radio');
  expect(options).toHaveLength(6);
  options.forEach((o) => expect(o).toHaveAttribute('aria-checked', 'false'));
  expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
});

test('picking a group and saving creates the exercise and closes', async () => {
  const onCreate = jest.fn();
  const onClose = jest.fn();
  renderSheet({ initialName: '  Zercher Squat ', onCreate, onClose });
  expect(screen.getByLabelText(/exercise name/i)).toHaveValue('Zercher Squat');

  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  expect(screen.getByRole('radio', { name: 'Legs' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Zercher Squat', muscle_group: 'legs' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

test('a failed save (onCreate returns false) keeps the sheet open', async () => {
  const onClose = jest.fn();
  const onCreate = jest.fn().mockResolvedValue(false);
  renderSheet({ initialName: 'Zercher Squat', onCreate, onClose });
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
  await waitFor(() => expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled());
  expect(onCreate).toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test('Cancel and the close button both dismiss without creating', () => {
  const onCreate = jest.fn();
  const onClose = jest.fn();
  renderSheet({ onCreate, onClose });
  fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
  fireEvent.click(screen.getByRole('button', { name: /^close$/i }));
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(onCreate).not.toHaveBeenCalled();
});

test('Strength is the default type and is sent as category strength', () => {
  const onCreate = jest.fn();
  renderSheet({ initialName: 'Zercher Squat', onCreate });
  expect(screen.getByRole('radio', { name: 'Strength' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ category: 'strength', muscle_group: 'legs' }));
});

test('Cardio hides the muscle-group picker and sends category cardio with legs', () => {
  const onCreate = jest.fn();
  renderSheet({ initialName: 'Assault Bike Intervals', onCreate });
  fireEvent.click(screen.getByRole('radio', { name: 'Cardio' }));
  expect(screen.queryByRole('radiogroup', { name: /muscle group/i })).not.toBeInTheDocument();
  const save = screen.getByRole('button', { name: /^save$/i });
  expect(save).toBeEnabled(); // no muscle group needed
  fireEvent.click(save);
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Assault Bike Intervals', category: 'cardio', muscle_group: 'legs' })
  );
});

test('switching back to Strength shows the picker again and requires a group', () => {
  renderSheet({ initialName: 'Thing' });
  fireEvent.click(screen.getByRole('radio', { name: 'Cardio' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Strength' }));
  expect(screen.getByRole('radiogroup', { name: /muscle group/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
});

test('editing shows no type toggle; a custom cardio exercise has no muscle-group picker', () => {
  renderSheet({ editing: { id: 7, name: 'Assault Bike', muscle_group: 'legs', category: 'cardio' } });
  expect(screen.queryByRole('radiogroup', { name: /type/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('radiogroup', { name: /muscle group/i })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
});

test('strengthOnly (superset partner) hides the type toggle and creates strength', () => {
  const onCreate = jest.fn();
  renderSheet({ initialName: 'Zercher Squat', onCreate, strengthOnly: true });
  expect(screen.queryByRole('radio', { name: 'Cardio' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ category: 'strength' }));
});

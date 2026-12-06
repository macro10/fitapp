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

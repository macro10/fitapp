import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SaveTemplateDialog from '../SaveTemplateDialog';
import { createTemplate } from '../../api';

jest.mock('../../api', () => ({ createTemplate: jest.fn() }));

const workout = {
  id: 1,
  name: 'Chest and Back Workout',
  performed_exercises: [
    { id: 21, exercise: { id: 5, name: 'Row' }, sets: 4 },
    { id: 20, exercise: { id: 2, name: 'Bench' }, sets: 3 },
  ],
};

beforeEach(() => createTemplate.mockReset());

test('prefills the workout name and saves edited name with ordered exercises', async () => {
  createTemplate.mockResolvedValue({ id: 9 });
  const onOpenChange = jest.fn();
  render(<SaveTemplateDialog open onOpenChange={onOpenChange} workout={workout} />);

  const input = screen.getByLabelText(/template name/i);
  expect(input).toHaveValue('Chest and Back Workout');

  fireEvent.change(input, { target: { value: '  Push Pull  ' } });
  fireEvent.click(screen.getByRole('button', { name: /save template/i }));

  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(createTemplate).toHaveBeenCalledWith({
    name: 'Push Pull',
    exercises: [
      { exercise_id: 2, target_sets: 3 },
      { exercise_id: 5, target_sets: 4 },
    ],
  });
});

test('disables save for a blank name', () => {
  render(<SaveTemplateDialog open onOpenChange={() => {}} workout={workout} />);
  fireEvent.change(screen.getByLabelText(/template name/i), { target: { value: '   ' } });
  expect(screen.getByRole('button', { name: /save template/i })).toBeDisabled();
});

test('shows an error and stays open when saving fails', async () => {
  createTemplate.mockRejectedValue(new Error('boom'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const onOpenChange = jest.fn();
  render(<SaveTemplateDialog open onOpenChange={onOpenChange} workout={workout} />);

  fireEvent.click(screen.getByRole('button', { name: /save template/i }));

  expect(await screen.findByText(/couldn.t save the template/i)).toBeInTheDocument();
  expect(onOpenChange).not.toHaveBeenCalled();
  console.error.mockRestore();
});

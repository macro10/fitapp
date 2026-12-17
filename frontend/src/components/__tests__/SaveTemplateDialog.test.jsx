import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import SaveTemplateDialog, { TEMPLATE_NAME_MAX } from '../SaveTemplateDialog';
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

test('renders as a bottom sheet listing the exercises it will include, in order', () => {
  render(<SaveTemplateDialog open onOpenChange={() => {}} workout={workout} />);
  expect(screen.getByTestId('sheet-handle')).toBeInTheDocument();
  const items = within(screen.getByRole('list', { name: /exercises in this template/i })).getAllByRole('listitem');
  expect(items.map((li) => li.textContent)).toEqual(['Bench3 sets', 'Row4 sets']);
});

test('over-length name shows an inline error and blocks save', () => {
  render(<SaveTemplateDialog open onOpenChange={() => {}} workout={workout} />);
  const input = screen.getByLabelText(/template name/i);
  fireEvent.change(input, { target: { value: 'x'.repeat(TEMPLATE_NAME_MAX + 1) } });
  expect(screen.getByText(/name is too long/i)).toBeInTheDocument();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByRole('button', { name: /save template/i })).toBeDisabled();

  fireEvent.change(input, { target: { value: 'x'.repeat(TEMPLATE_NAME_MAX) } });
  expect(screen.queryByText(/name is too long/i)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /save template/i })).toBeEnabled();
});

test('keeps cardio exercises with no target, listed as Cardio', async () => {
  createTemplate.mockResolvedValue({ id: 10 });
  const mixed = { id: 2, name: 'Chest Workout', performed_exercises: [
    { id: 30, exercise: { id: 8, name: 'Running', category: 'cardio' }, sets: 0, reps_per_set: [], duration_sec: 600 },
    { id: 31, exercise: { id: 2, name: 'Bench' }, sets: 3 },
  ] };
  render(<SaveTemplateDialog open onOpenChange={() => {}} workout={mixed} />);
  const items = within(screen.getByRole('list', { name: /exercises in this template/i })).getAllByRole('listitem');
  expect(items.map((li) => li.textContent)).toEqual(['RunningCardio', 'Bench3 sets']);
  fireEvent.click(screen.getByRole('button', { name: /save template/i }));
  await waitFor(() => expect(createTemplate).toHaveBeenCalledWith({
    name: 'Chest Workout',
    exercises: [{ exercise_id: 8, target_sets: null }, { exercise_id: 2, target_sets: 3 }],
  }));
});

test('a cardio-only workout can be saved as a template', async () => {
  createTemplate.mockResolvedValue({ id: 11 });
  const cardioOnly = { id: 3, name: 'Cardio Workout', performed_exercises: [
    { id: 40, exercise: { id: 8, name: 'Running', category: 'cardio' }, sets: 0, reps_per_set: [], duration_sec: 1800, distance: 3.1, distance_unit: 'mi' },
  ] };
  render(<SaveTemplateDialog open onOpenChange={() => {}} workout={cardioOnly} />);
  expect(screen.getByText(/1 exercise,/)).toBeInTheDocument();
  const save = screen.getByRole('button', { name: /save template/i });
  expect(save).toBeEnabled();
  fireEvent.click(save);
  await waitFor(() => expect(createTemplate).toHaveBeenCalledWith({
    name: 'Cardio Workout', exercises: [{ exercise_id: 8, target_sets: null }],
  }));
});

test('back and Escape keep the typed name for that workout only; Cancel drops it', () => {
  const dialog = (props) => <SaveTemplateDialog open onOpenChange={() => {}} workout={workout} {...props} />;
  const input = () => screen.getByLabelText(/template name/i);
  const { rerender } = render(dialog());
  fireEvent.change(input(), { target: { value: 'Push Pull' } });
  fireEvent.keyDown(input(), { key: 'Escape' });
  rerender(dialog({ open: false }));
  rerender(dialog({ workout: { ...workout, id: 2, name: 'Leg Workout' } }));
  expect(input()).toHaveValue('Leg Workout');
  rerender(dialog({ open: false }));
  rerender(dialog());
  expect(input()).toHaveValue('Push Pull');

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  rerender(dialog({ open: false }));
  rerender(dialog());
  expect(input()).toHaveValue('Chest and Back Workout');
});

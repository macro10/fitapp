import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RenameWorkoutDialog, { WORKOUT_NAME_MAX } from '../RenameWorkoutDialog';
import { clearFormMemory } from '../../hooks/useFormMemory';

const mockToast = jest.fn();
jest.mock('../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));

const workout = { id: 7, name: 'Chest Workout' };
const onOpenChange = jest.fn();
const onRename = jest.fn();
const dialog = (props) => (
  <RenameWorkoutDialog open onOpenChange={onOpenChange} workout={workout} onRename={onRename} {...props} />
);
const input = () => screen.getByLabelText('Workout name');
const save = () => screen.getByRole('button', { name: 'Save' });
const type = (value) => fireEvent.change(input(), { target: { value } });

beforeEach(() => {
  [mockToast, onOpenChange, onRename].forEach((f) => f.mockReset());
  clearFormMemory();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => console.error.mockRestore());

test('prefilled; Save only for a changed name of 1 to 100 characters, spaces around it not counted', () => {
  render(dialog());
  expect(input()).toHaveValue('Chest Workout');
  expect(save()).toBeDisabled();
  type('  Chest Workout ');
  expect(save()).toBeDisabled();
  type('   ');
  expect(save()).toBeDisabled();
  type('x'.repeat(WORKOUT_NAME_MAX + 1));
  expect(save()).toBeDisabled();
  expect(input()).toHaveAttribute('aria-invalid', 'true');
  type(` ${'x'.repeat(WORKOUT_NAME_MAX)} `);
  expect(save()).toBeEnabled();
});

test('saves the trimmed name and closes', async () => {
  onRename.mockResolvedValue();
  render(dialog());
  type('  Push day ');
  fireEvent.click(save());
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(onRename).toHaveBeenCalledTimes(1);
  expect(onRename).toHaveBeenCalledWith('Push day');
});

test('a failure keeps the text, says so and puts the focus back in the field', async () => {
  onRename.mockRejectedValue(new Error('offline'));
  render(dialog());
  type('Push day');
  fireEvent.click(save());
  expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t rename/i);
  expect(input()).toHaveValue('Push day');
  expect(input()).toHaveFocus();
  expect(save()).toBeEnabled();
  expect(onOpenChange).not.toHaveBeenCalled();
});

test('a failure after the sheet was closed is told in a toast, and the text is still there', async () => {
  let fail;
  onRename.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
  const { rerender } = render(dialog());
  type('Push day');
  fireEvent.click(save());
  rerender(dialog({ open: false }));
  await act(async () => fail(new Error('offline')));
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Couldn’t rename the workout' }));
  rerender(dialog());
  expect(input()).toHaveValue('Push day');
});

test('Cancel drops what was typed', () => {
  const { rerender } = render(dialog());
  type('Push day');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  rerender(dialog({ open: false }));
  rerender(dialog());
  expect(input()).toHaveValue('Chest Workout');
});

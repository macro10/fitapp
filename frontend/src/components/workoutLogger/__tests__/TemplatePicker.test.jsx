import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import TemplatePicker from '../TemplatePicker';
import { getTemplates, deleteTemplate } from '../../../api';
import { swipeOpen, touchPhone } from '../../../test/swipe';

const mockToast = jest.fn();
jest.mock('../../../api', () => ({ getTemplates: jest.fn(), deleteTemplate: jest.fn() }));
jest.mock('../../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));

const NAMES = ['Bench Press', 'Overhead Press', 'Dips'];
const t = (id, name, n) => ({
  id, name, exercises: Array.from({ length: n }, (_, i) => ({ id: i, exercise: { id: i, name: NAMES[i] }, order: i, target_sets: 3 })),
});
// ⋯ menu → "Delete template"
const openDeleteViaMenu = async (name) => {
  fireEvent.click(await screen.findByRole('button', { name: `More actions for ${name}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete template' }));
};

afterEach(() => jest.restoreAllMocks());
beforeEach(() => { getTemplates.mockReset(); deleteTemplate.mockReset(); mockToast.mockReset(); });

test('lists templates with name, exercise count and exercise-name preview, and picks one', async () => {
  const push = t(1, 'Push Day', 3);
  getTemplates.mockResolvedValue([push, t(2, 'Legs', 1)]);
  const onPick = jest.fn();
  render(<TemplatePicker onPick={onPick} />);
  const pushRow = await screen.findByRole('button', { name: 'Start Push Day' });
  expect(pushRow).toHaveTextContent('3 exercises');
  expect(pushRow).toHaveTextContent('Bench Press, Overhead Press, Dips');
  expect(screen.getByRole('button', { name: 'Start Legs' })).toHaveTextContent('1 exercise');
  fireEvent.click(screen.getByRole('button', { name: 'Start Push Day' }));
  expect(onPick).toHaveBeenCalledWith(push);
});

test('shows an empty state when the user has no templates', async () => {
  getTemplates.mockResolvedValue([]);
  render(<TemplatePicker onPick={() => {}} />);
  expect(await screen.findByText('No templates yet')).toBeInTheDocument();
});

test('delete via ⋯ asks for in-app confirmation, then removes the template from the list', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3), t(2, 'Legs', 1)]);
  deleteTemplate.mockResolvedValue({});
  const onPick = jest.fn();
  render(<TemplatePicker onPick={onPick} />);
  await openDeleteViaMenu('Push Day');
  expect(onPick).not.toHaveBeenCalled();
  expect(deleteTemplate).not.toHaveBeenCalled();
  const sheet = await screen.findByRole('alertdialog');
  expect(sheet).toHaveTextContent('Delete template “Push Day”?');
  expect(within(sheet).getAllByRole('button').map((b) => b.textContent)).toEqual(['Delete', 'Keep']);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Start Push Day' })).not.toBeInTheDocument());
  expect(deleteTemplate).toHaveBeenCalledWith(1);
  expect(screen.getByRole('button', { name: 'Start Legs' })).toBeInTheDocument();
});

test('cancelling the confirm keeps the template', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3)]);
  render(<TemplatePicker onPick={() => {}} />);
  await openDeleteViaMenu('Push Day');
  fireEvent.click(await screen.findByRole('button', { name: 'Keep' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(deleteTemplate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Start Push Day' })).toBeInTheDocument();
});

test('failed delete keeps the template and shows an error toast', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3)]);
  deleteTemplate.mockRejectedValue(new Error('boom'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
  render(<TemplatePicker onPick={() => {}} />);
  await openDeleteViaMenu('Push Day');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
  expect(screen.getByRole('button', { name: 'Start Push Day' })).toBeInTheDocument();
});

test('delete via the swipe action also confirms first', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3)]);
  deleteTemplate.mockResolvedValue({});
  touchPhone();
  render(<TemplatePicker onPick={() => {}} />);
  await swipeOpen(await screen.findByRole('button', { name: 'Start Push Day' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete template Push Day' }));
  const sheet = await screen.findByRole('alertdialog');
  expect(deleteTemplate).not.toHaveBeenCalled();
  fireEvent.click(within(sheet).getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('No templates yet')).toBeInTheDocument();
  expect(deleteTemplate).toHaveBeenCalledWith(1);
});

test('a template already deleted elsewhere (404) is removed without an error toast', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3), t(2, 'Legs', 1)]);
  deleteTemplate.mockRejectedValue({ response: { status: 404 } });
  render(<TemplatePicker onPick={() => {}} />);
  await openDeleteViaMenu('Push Day');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Start Push Day' })).not.toBeInTheDocument());
  expect(mockToast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
});

test('a template with cardio (no target) lists and picks like any other', async () => {
  const runDay = { id: 3, name: 'Run Day', exercises: [
    { id: 1, exercise: { id: 8, name: 'Running', category: 'cardio' }, order: 0, target_sets: null },
    { id: 2, exercise: { id: 0, name: 'Bench Press' }, order: 1, target_sets: 3 },
  ] };
  getTemplates.mockResolvedValue([runDay]);
  const onPick = jest.fn();
  render(<TemplatePicker onPick={onPick} />);
  const row = await screen.findByRole('button', { name: 'Start Run Day' });
  expect(row).toHaveTextContent('2 exercises');
  expect(row).toHaveTextContent('Running, Bench Press');
  fireEvent.click(row);
  expect(onPick).toHaveBeenCalledWith(runDay);
});

test('templates sit in one group under "Your templates" with a hint on adding more', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3), t(2, 'Legs', 1)]);
  render(<TemplatePicker onPick={() => {}} />);
  const group = await screen.findByRole('region', { name: 'Your templates' });
  expect(within(group).getAllByTestId('template-row')).toHaveLength(2);
  expect(screen.getByText('Save a finished workout as a template to add it here.')).toBeInTheDocument();
});

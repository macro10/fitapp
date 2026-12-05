import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import TemplatePicker from '../TemplatePicker';
import { getTemplates, deleteTemplate } from '../../../api';

const mockToast = jest.fn();
jest.mock('../../../api', () => ({ getTemplates: jest.fn(), deleteTemplate: jest.fn() }));
jest.mock('../../../hooks/use-toast', () => ({ useToast: () => ({ toast: mockToast }) }));

const t = (id, name, n) => ({
  id, name, exercises: Array.from({ length: n }, (_, i) => ({ id: i, exercise: { id: i }, order: i, target_sets: 3 })),
});

afterEach(() => jest.restoreAllMocks());
beforeEach(() => { getTemplates.mockReset(); deleteTemplate.mockReset(); mockToast.mockReset(); });

test('lists templates with exercise counts and picks one', async () => {
  const push = t(1, 'Push Day', 3);
  getTemplates.mockResolvedValue([push, t(2, 'Legs', 1)]);
  const onPick = jest.fn();
  render(<TemplatePicker onPick={onPick} />);
  expect(await screen.findByText('Start from template')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start Push Day' })).toHaveTextContent('3 exercises');
  expect(screen.getByRole('button', { name: 'Start Legs' })).toHaveTextContent('1 exercise');
  fireEvent.click(screen.getByRole('button', { name: 'Start Push Day' }));
  expect(onPick).toHaveBeenCalledWith(push);
});

test('renders nothing when the user has no templates', async () => {
  getTemplates.mockResolvedValue([]);
  const { container } = render(<TemplatePicker onPick={() => {}} />);
  await waitFor(() => expect(getTemplates).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});

test('delete asks for in-app confirmation, then removes the template from the list', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3), t(2, 'Legs', 1)]);
  deleteTemplate.mockResolvedValue({});
  const onPick = jest.fn();
  render(<TemplatePicker onPick={onPick} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete template Push Day' }));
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
  fireEvent.click(await screen.findByRole('button', { name: 'Delete template Push Day' }));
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
  fireEvent.click(await screen.findByRole('button', { name: 'Delete template Push Day' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
  expect(screen.getByRole('button', { name: 'Start Push Day' })).toBeInTheDocument();
});

test('removing the last template hides the section', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3)]);
  deleteTemplate.mockResolvedValue({});
  render(<TemplatePicker onPick={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete template Push Day' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByText('Start from template')).not.toBeInTheDocument());
});

test('a template already deleted elsewhere (404) is removed without an error toast', async () => {
  getTemplates.mockResolvedValue([t(1, 'Push Day', 3), t(2, 'Legs', 1)]);
  deleteTemplate.mockRejectedValue({ response: { status: 404 } });
  render(<TemplatePicker onPick={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete template Push Day' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Start Push Day' })).not.toBeInTheDocument());
  expect(mockToast).not.toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }));
});

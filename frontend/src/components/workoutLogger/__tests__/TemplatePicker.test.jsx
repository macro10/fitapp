import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import TemplatePicker from '../TemplatePicker';
import { getTemplates } from '../../../api';

jest.mock('../../../api', () => ({ getTemplates: jest.fn() }));

const t = (id, name, n) => ({
  id, name, exercises: Array.from({ length: n }, (_, i) => ({ id: i, exercise: { id: i }, order: i, target_sets: 3 })),
});

beforeEach(() => getTemplates.mockReset());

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

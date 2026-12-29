// "Worth a look" on Progress: one suggestion or nothing, and "Not now".
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NextStepCard from '../cards/NextStepCard';
import { dismissNextStep, getNextStep } from '../../../api';

jest.mock('../../../api', () => ({ getNextStep: jest.fn(), dismissNextStep: jest.fn() }));

beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date(2026, 11, 16, 1)); });
afterEach(() => {
  jest.useRealTimers();
  jest.resetAllMocks();
});

const BENCH = {
  kind: 'lift', topic: 'lift:7', reason: 'untrained', best: null, last_trained: '2026-12-04', days_since: 12,
  exercise: { id: 7, name: 'Bench', category: 'strength', body_weight_share: null },
};
const card = (refresh = 0) => <MemoryRouter><NextStepCard refresh={refresh} /></MemoryRouter>;
const show = async () => {
  let view;
  await act(async () => { view = render(card()); });
  return view;
};
const tapNotNow = () => fireEvent.click(screen.getByRole('button', { name: 'Not now' }));

test('shows one suggestion with one link', async () => {
  getNextStep.mockResolvedValue(BENCH);
  await show();
  expect(getNextStep).toHaveBeenCalledWith('2026-12-16');
  expect(screen.getByRole('region', { name: 'Worth a look' })).toHaveTextContent('Bench could use a visitLast trained Dec 4.');
  expect(screen.getAllByRole('link')).toHaveLength(1);
});

test('nothing at all while loading, on an error or without a suggestion', async () => {
  getNextStep.mockReturnValueOnce(new Promise(() => {}));
  expect((await show()).container).toBeEmptyDOMElement();
  getNextStep.mockRejectedValueOnce(new Error('offline'));
  expect((await show()).container).toBeEmptyDOMElement();
  getNextStep.mockResolvedValueOnce(null);
  expect((await show()).container).toBeEmptyDOMElement();
});

test('"Not now" hides it at once and keeps the place for the keyboard', async () => {
  getNextStep.mockResolvedValue(BENCH);
  let saved;
  dismissNextStep.mockReturnValue(new Promise((resolve) => { saved = resolve; }));
  await show();
  tapNotNow();
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  expect(screen.getByText('Hidden for now.')).toHaveFocus();
  expect(dismissNextStep).toHaveBeenCalledWith('lift:7', '2026-12-16');

  // coming back to the page while it saves must not bring it back
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  await act(async () => { saved(); });
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
});

test('a failed save brings it back with a quiet line', async () => {
  getNextStep.mockResolvedValue(BENCH);
  dismissNextStep.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce();
  await show();
  await act(async () => { tapNotNow(); });
  expect(screen.getByRole('status')).toHaveTextContent("Couldn't save that. You can try again.");
  expect(screen.getByRole('button', { name: 'Not now' })).toHaveFocus();
  await act(async () => { tapNotNow(); });
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
});

test('loads again when the Habit Goal changed or the page is reopened', async () => {
  getNextStep.mockResolvedValueOnce(BENCH).mockResolvedValueOnce(null).mockResolvedValueOnce(BENCH);
  const { rerender } = await show();
  await act(async () => { rerender(card(1)); });
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(screen.getByRole('region', { name: 'Worth a look' })).toBeInTheDocument();
});

test('a first answer after the page is on screen waits for the next visit; a later change still shows', async () => {
  getNextStep.mockResolvedValue(BENCH);
  const late = (refresh) => <MemoryRouter><NextStepCard refresh={refresh} late /></MemoryRouter>;
  let view;
  await act(async () => { view = render(late(0)); });
  expect(screen.queryByText('Worth a look')).not.toBeInTheDocument();
  getNextStep.mockResolvedValue({ ...(await getNextStep()) }); // a new object, as every answer is
  await act(async () => { view.rerender(late(1)); });
  expect(screen.getByText('Worth a look')).toBeInTheDocument();
});

test('quiet: nothing shows, and the answer is ready when it ends', async () => {
  getNextStep.mockResolvedValue(BENCH);
  const at = (quiet) => <MemoryRouter><NextStepCard refresh={0} quiet={quiet} /></MemoryRouter>;
  let view;
  await act(async () => { view = render(at(true)); });
  expect(screen.queryByText('Worth a look')).not.toBeInTheDocument();
  view.rerender(at(false));
  expect(screen.getByText('Worth a look')).toBeInTheDocument();
});

test('a kind this version does not know shows nothing', async () => {
  getNextStep.mockResolvedValue({ kind: 'muscle', topic: 'muscle:legs', muscle_group: 'legs' });
  expect((await show()).container).toBeEmptyDOMElement();
});

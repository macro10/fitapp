import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OverallProgressTab from '../tabs/OverallProgressTab';
import * as api from '../../../api';

jest.mock('../../../api', () => ({
  getHabitGoal: jest.fn(), setHabitGoal: jest.fn(), getNextStep: jest.fn(), dismissNextStep: jest.fn(), getStrengthGoals: jest.fn(),
  getReachedStrengthGoals: jest.fn(), getWeeklyFrequencyAnalytics: jest.fn(), getMuscleBalance: jest.fn(), getBestLifts: jest.fn(),
}));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ username: 'kept' }) }));
jest.mock('../cards/HabitGoalWeek', () => ({ goal }) => <p>Goal {goal.days_per_week}</p>);
let mockSteps = []; // every Next Step that was rendered, also one that went away again
jest.mock('../../../utils/nextStep', () => ({
  nextStepWords: (step) => {
    mockSteps.push(step.title);
    return { title: step.title, line: 'line', link: { to: '/x', label: 'Open' } };
  },
}));

const LOADS = ['getHabitGoal', 'getNextStep', 'getStrengthGoals', 'getReachedStrengthGoals', 'getWeeklyFrequencyAnalytics', 'getMuscleBalance', 'getBestLifts'];
const never = () => new Promise(() => {});
const stall = () => LOADS.forEach((name) => api[name].mockImplementation(never));
const open = () => render(<MemoryRouter><OverallProgressTab /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  api.getHabitGoal.mockResolvedValue({ days_per_week: null, pending: null, suggested_days_per_week: 3 });
  api.getNextStep.mockResolvedValue({ topic: 'rows', title: 'Try rows' });
  api.getStrengthGoals.mockResolvedValue([]);
  api.getReachedStrengthGoals.mockResolvedValue([{ id: 1 }]);
  api.getWeeklyFrequencyAnalytics.mockResolvedValue({ weekly_frequency: [] });
  api.getMuscleBalance.mockResolvedValue({ groups: [] });
  api.getBestLifts.mockResolvedValue({ lifts: [], bodyweight: [], cardio: [] });
});

async function visit() {
  const page = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Not now' })); // the setup card's
  expect(await screen.findByText('Try rows')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  return page;
}

test('reopened: every card at once, without a wait or placeholders', async () => {
  (await visit()).unmount();
  stall();
  open();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.getByText('Set a weekly goal')).toBeInTheDocument();
  expect(screen.getByText('Add a strength goal').closest('.hidden')).toBeNull();
  ['Try rows', 'Reached', 'Consistency', 'Muscle balance', 'Best lifts'].forEach((text) => expect(screen.getByText(text)).toBeInTheDocument());
});

test('reopened: what changed elsewhere shows once the fresh answer is in', async () => {
  (await visit()).unmount();
  api.getNextStep.mockResolvedValue({ topic: 'legs', title: 'Train legs' });
  open();
  expect(screen.getByText('Try rows')).toBeInTheDocument();
  expect(await screen.findByText('Train legs')).toBeInTheDocument();
});

test('"Not now" holds after leaving, also against an answer that came in while it was being saved', async () => {
  let saved;
  api.dismissNextStep.mockImplementation(() => new Promise((resolve) => { saved = resolve; }));
  const { unmount } = await visit();
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(screen.queryByText('Try rows')).not.toBeInTheDocument();
  await act(async () => saved());
  expect(screen.queryByText('Try rows')).not.toBeInTheDocument();
  unmount();
  stall();
  open();
  expect(screen.queryByText('Try rows')).not.toBeInTheDocument();
});

test('reopened while the Habit Goal setup asks: the Next Step is not there for a moment, which would move the page', async () => {
  const { unmount } = open();
  await screen.findByRole('button', { name: 'Aim for 3 a week' });
  await act(async () => {});
  unmount();
  stall();
  mockSteps = [];
  open();
  expect(screen.getByRole('button', { name: 'Aim for 3 a week' })).toBeInTheDocument();
  expect(mockSteps).toEqual([]);
});

test('a new weekly goal is there on return', async () => {
  api.setHabitGoal.mockResolvedValue({ days_per_week: 3, pending: null, suggested_days_per_week: 3 });
  const { unmount } = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Aim for 3 a week' }));
  expect(await screen.findByText('Goal 3')).toBeInTheDocument();
  unmount();
  stall();
  open();
  expect(screen.getByText('Goal 3')).toBeInTheDocument();
});

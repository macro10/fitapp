import { act, renderHook, waitFor } from '@testing-library/react';
import { getMuscleBalance, saveSetGoal } from '../../api';
import { getKept, setKept } from '../../utils/keptPages';
import { useAreas } from '../useAreas';

jest.mock('../../api', () => ({ getMuscleBalance: jest.fn(), saveSetGoal: jest.fn() }));
jest.mock('../../utils/setGoals', () => ({ withLevel: (balance) => balance }));

const balance = { groups: [{ muscle_group: 'legs', level: 'normal', goal: 10 }, { muscle_group: 'chest', level: 'normal', goal: 10 }] };

const choose = async (group, level) => {
  getMuscleBalance.mockResolvedValue(balance);
  const { result } = renderHook(() => useAreas());
  await waitFor(() => expect(result.current.data).toBeDefined());
  await act(async () => { result.current.saveLevel(group, level); });
  return result;
};

beforeEach(() => {
  setKept('area:legs', { weekly_sets: { goal: 10 } });
  setKept('area:chest', { weekly_sets: { goal: 10 } });
});

test('a saved Set Goal drops the kept Area page of that group only, so it never opens with the old goal', async () => {
  saveSetGoal.mockResolvedValue(balance);
  await choose('legs', 'focus');
  await waitFor(() => expect(getKept('area:legs')).toBeUndefined());
  expect(getKept('area:chest')).toBeDefined();
});

test('a Set Goal that could not be saved leaves the kept Area page', async () => {
  saveSetGoal.mockRejectedValue(new Error('offline'));
  const result = await choose('legs', 'focus');
  await waitFor(() => expect(result.current.failed).toEqual({ group: 'legs', level: 'focus' }));
  expect(getKept('area:legs')).toBeDefined();
});

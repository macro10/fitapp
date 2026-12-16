// Gender in the account preferences: undefined = not known, null = not chosen yet, else female | male.
import { act, renderHook, waitFor } from '@testing-library/react';
import { PreferencesProvider, usePreferences } from '../PreferencesContext';
import { getProfile, updateProfile } from '../../api';

jest.mock('../../api', () => ({ getProfile: jest.fn(), updateProfile: jest.fn() }));
let mockAuthenticated;
jest.mock('../AuthContext', () => ({ useAuth: () => ({ isAuthenticated: mockAuthenticated }) }));

const open = () => renderHook(() => usePreferences(), { wrapper: PreferencesProvider });

beforeEach(() => {
  mockAuthenticated = true;
  localStorage.clear();
  jest.resetAllMocks();
});

test('not known until the profile arrives, then null for a user who has not chosen', async () => {
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
  const { result } = open();
  expect(result.current.gender).toBeUndefined();
  await waitFor(() => expect(result.current.gender).toBeNull());
});

test('a saved choice survives a reload and is forgotten on logout', async () => {
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
  const first = open();
  await waitFor(() => expect(first.result.current.gender).toBe('female'));
  first.unmount();

  getProfile.mockReturnValue(new Promise(() => {}));
  const second = open();
  expect(second.result.current.gender).toBe('female');
  mockAuthenticated = false;
  second.rerender();
  expect(second.result.current.gender).toBeUndefined();
  expect(localStorage.getItem('gender')).toBeNull();
});

test('a failed save goes back to nothing chosen', async () => {
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
  updateProfile.mockRejectedValue(new Error('500'));
  const { result } = open();
  await waitFor(() => expect(result.current.gender).toBeNull());
  let ok;
  await act(async () => { ok = await result.current.setGender('male'); });
  expect(ok).toBe(false);
  expect(updateProfile).toHaveBeenCalledWith({ gender: 'male' });
  expect(result.current.gender).toBeNull();
});

test('a unit change made while the profile loads does not lose the gender', async () => {
  let resolveGet;
  getProfile.mockReturnValue(new Promise((r) => { resolveGet = r; }));
  updateProfile.mockResolvedValue({ weight_unit: 'kg', gender: 'female' });
  const { result } = open();
  await act(async () => { await result.current.setWeightUnit('kg'); });
  await act(async () => { resolveGet({ weight_unit: 'lb', gender: 'female' }); });
  expect(result.current.gender).toBe('female');
  expect(result.current.weightUnit).toBe('kg');
});

test('a failed profile load leaves it unknown, says so, and can be retried', async () => {
  getProfile.mockRejectedValueOnce(new Error('offline'));
  const { result } = open();
  await waitFor(() => expect(result.current.loadFailed).toBe(true));
  expect(result.current.gender).toBeUndefined();
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'male' });
  await act(async () => { await result.current.reload(); });
  expect(result.current.gender).toBe('male');
  expect(result.current.loadFailed).toBe(false);
});

test('two quick saves: the first reply landing after the second failed is what shows', async () => {
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
  const { result } = open();
  await waitFor(() => expect(result.current.gender).toBeNull());
  let answerFirst;
  updateProfile.mockReturnValueOnce(new Promise((r) => { answerFirst = r; })).mockRejectedValueOnce(new Error('500'));
  act(() => { result.current.setGender('female'); });
  await act(async () => { await result.current.setGender('male'); });
  await act(async () => { answerFirst({ weight_unit: 'lb', gender: 'female' }); });
  expect(result.current.gender).toBe('female');
  expect(localStorage.getItem('gender')).toBe('female');
});

test('two quick saves: the second failing after the first landed goes back to the first', async () => {
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: null });
  const { result } = open();
  await waitFor(() => expect(result.current.gender).toBeNull());
  let failSecond;
  updateProfile
    .mockResolvedValueOnce({ weight_unit: 'lb', gender: 'female' })
    .mockReturnValueOnce(new Promise((_, reject) => { failSecond = reject; }));
  await act(async () => { result.current.setGender('female'); result.current.setGender('male'); });
  expect(result.current.gender).toBe('male');
  await act(async () => { failSecond(new Error('500')); });
  expect(result.current.gender).toBe('female');
});

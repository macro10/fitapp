import { renderHook, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthContext';
import api from '../../apiClient';
import { useFormMemory } from '../../hooks/useFormMemory';

jest.mock('../../apiClient', () => ({ __esModule: true, default: { post: jest.fn(), defaults: { headers: { common: {} } } } }));

test('register sends the gender with the new account', async () => {
  api.post.mockResolvedValue({ data: { access: 'a', refresh: 'r' } });
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await act(async () => { await result.current.register('sam', 'longenough', 'female').catch(() => {}); });
  expect(api.post).toHaveBeenCalledWith('register/', { username: 'sam', password: 'longenough', gender: 'female' });
});

test('logout forgets what was typed into forms', () => {
  const typed = () => renderHook(() => useFormMemory('goal', { weight: '' })).result;
  const form = typed();
  act(() => form.current[1]({ weight: '225' }));
  expect(typed().current[0].weight).toBe('225');
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  act(() => result.current.logout());
  expect(typed().current[0].weight).toBe('');
});

import { act, render } from '@testing-library/react';
import api from '../../apiClient';
import { getKept, keepPlace, placeOf, setKept } from '../../utils/keptPages';
import { navTraceCount, resetNavTraceForTests, setNavTrace, traceNav } from '../../utils/navTrace';
import { AuthProvider, useAuth } from '../AuthContext';

jest.mock('../../apiClient', () => ({
  __esModule: true,
  default: { post: jest.fn(), defaults: { headers: { common: {} } } },
}));

let auth;
function Probe() {
  auth = useAuth();
  return null;
}

beforeEach(() => {
  localStorage.clear();
  api.post.mockResolvedValue({ data: { access: 'a', refresh: 'r' } });
  render(<AuthProvider><Probe /></AuthProvider>);
  setKept('feed', 'mine');
  keepPlace('/friends', 300);
});

test.each([
  ['logging out', () => auth.logout()],
  ['logging in', () => auth.login('sam', 'pw')],
])('%s clears what pages kept', async (_, action) => {
  await act(async () => { await action(); });
  expect(getKept('feed')).toBeUndefined();
  expect(placeOf('/friends')).toBe(0);
});

test('logging out clears the nav trace', async () => {
  setNavTrace(true);
  traceNav('tap', { what: 'x' });
  expect(navTraceCount()).toBeGreaterThan(0);
  await act(async () => { auth.logout(); });
  expect(navTraceCount()).toBe(0);
  resetNavTraceForTests();
});

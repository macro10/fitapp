import { markSocialSeen } from '../api';
import api from '../apiClient';

jest.mock('../apiClient', () => ({ __esModule: true, default: { post: jest.fn() } }));

test('"seen" says up to when, if the server said so', async () => {
  const url = expect.stringMatching(/\/api\/social\/seen\/$/);
  await markSocialSeen('2026-12-31T10:00:00Z');
  expect(api.post).toHaveBeenLastCalledWith(url, { up_to: '2026-12-31T10:00:00Z' });
  await markSocialSeen();
  expect(api.post).toHaveBeenLastCalledWith(url, {});
});

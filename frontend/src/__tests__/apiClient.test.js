import api from '../apiClient';

const reject401 = (config) =>
  Promise.reject(Object.assign(new Error('401'), { config, response: { status: 401, data: {} } }));

let hrefSetter;
beforeEach(() => {
  localStorage.clear();
  api.defaults.adapter = jest.fn(reject401);
  hrefSetter = jest.fn();
  delete window.location;
  window.location = Object.defineProperty({}, 'href', { set: hrefSetter, get: () => '/' });
});

test.each(['login/', 'register/'])('a 401 from %s reaches the caller without a refresh/redirect', async (url) => {
  await expect(api.post(url, {})).rejects.toMatchObject({ response: { status: 401 } });
  expect(api.defaults.adapter).toHaveBeenCalledTimes(1);
  expect(hrefSetter).not.toHaveBeenCalled();
});

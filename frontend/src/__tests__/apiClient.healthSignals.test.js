import api from "../apiClient";
import { configureHealthSignals } from "../utils/healthSignals";

let send;
beforeEach(() => {
  send = jest.fn();
  configureHealthSignals({ enabled: true, send });
  window.history.replaceState(null, "", "/workouts/12");
});
afterEach(() => {
  configureHealthSignals();
  window.history.replaceState(null, "", "/");
});

// An axios adapter that fails the way the network layer does
const failing = (status) => (config) => Promise.reject(
  Object.assign(new Error("failed"), { isAxiosError: true, config, response: status ? { status, data: {}, config } : undefined })
);
const call = (url, status) => api.get(url, { adapter: failing(status), _retry: true }).catch((error) => error);

test("a 5xx answer is reported with the API route pattern and status, and still reaches the caller", async () => {
  const error = await call("workouts/12/?summary=1", 500);
  expect(error.response.status).toBe(500);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith("errors/", {
    kind: "network", message: "GET /api/workouts/:id/ answered 500", route: "/workouts/:id", status: 500,
  });
});

test("a network failure is reported without a status", async () => {
  await call("feed/workouts/77/");
  expect(send.mock.calls[0][1]).toEqual({ kind: "network", message: "GET /api/feed/workouts/:id/ did not answer", route: "/workouts/:id" });
});

test("400, 401, 403 and 404 send nothing", async () => {
  for (const status of [400, 401, 403, 404]) await call("workouts/12/", status); // eslint-disable-line no-await-in-loop
  expect(send).not.toHaveBeenCalled();
});

test("a failing health call never reports itself", async () => {
  await call("health/errors/", 500);
  await call("health/screens/");
  expect(send).not.toHaveBeenCalled();
});

test("a failing report does not change what the caller gets", async () => {
  send.mockImplementation(() => { throw new Error("blocked"); });
  const error = await call("workouts/", 502);
  expect(error.response.status).toBe(502);
});

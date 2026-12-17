import { removePushSubscriptionAs } from "../api";

jest.mock("../apiClient", () => ({ __esModule: true, default: {} }));

const tokens = { access: "old", refresh: "refresh" };
const sent = () => fetch.mock.calls.map(([url, { headers, body }]) => [
  url.replace(/^.*\/api\//, ""), headers.Authorization, JSON.parse(body),
]);
afterEach(() => { delete global.fetch; });

test("sends it with the given token", async () => {
  global.fetch = jest.fn().mockResolvedValue({ status: 204, ok: true });
  await removePushSubscriptionAs(tokens, "e");
  expect(sent()).toEqual([["push/subscriptions/remove/", "Bearer old", { endpoint: "e" }]]);
});

test("an expired token is renewed once", async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ status: 401 })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ access: "new" }) })
    .mockResolvedValue({ status: 204 });
  await removePushSubscriptionAs(tokens, "e");
  expect(sent()).toEqual([
    ["push/subscriptions/remove/", "Bearer old", { endpoint: "e" }],
    ["login/refresh/", undefined, { refresh: "refresh" }],
    ["push/subscriptions/remove/", "Bearer new", { endpoint: "e" }],
  ]);
});

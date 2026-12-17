import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { addPushSubscription, getPush, removePushSubscriptionAs } from "../../api";
import { AuthProvider, useAuth } from "../../contexts/AuthContext";
import { getKept, setKept } from "../../utils/keptPages";
import { FRIENDS_KEY } from "../../utils/keptFriends";
import { PUBLIC_KEY, installFakePush, removeFakePush } from "../../test/fakePush";
import PushKeeper from "../PushKeeper";

jest.mock("../../api");
jest.mock("../../apiClient", () => ({
  __esModule: true,
  default: { post: jest.fn(), defaults: { headers: { common: {} } } },
}));

let auth;
function Probe() {
  auth = useAuth();
  return <p data-testid="path">{useLocation().pathname}</p>;
}
const start = () => act(async () => {
  render(<AuthProvider><MemoryRouter><PushKeeper /><Probe /></MemoryRouter></AuthProvider>);
});
const answer = { available: true, public_key: PUBLIC_KEY, settings: {} };

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
  Object.entries({ token: "access", refresh: "refresh", username: "noah", pushUser: "noah" })
    .forEach(([key, value]) => localStorage.setItem(key, value));
  getPush.mockResolvedValue(answer);
  addPushSubscription.mockResolvedValue(answer);
  removePushSubscriptionAs.mockResolvedValue();
});
afterEach(removeFakePush);

test("a browser without push: starts, logs out, asks nothing", async () => {
  await start();
  await act(async () => auth.logout());
  expect(getPush).not.toHaveBeenCalled();
  expect(localStorage.getItem("token")).toBeNull();
});

describe("on start", () => {
  test("on here: gives the server the device again, without a prompt", async () => {
    const fake = installFakePush({ permission: "granted", subscribed: true });
    await start();
    expect(addPushSubscription).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "https://push.example/old" }));
    expect(fake.pushManager.subscribe).not.toHaveBeenCalled();
    expect(fake.Notification.requestPermission).not.toHaveBeenCalled();
  });

  test.each([["the browser dropped it", {}], ["the server has a new key", { subscribed: true, key: [9, 9] }]])(
    "%s: subscribes again",
    async (_, browser) => {
      installFakePush({ permission: "granted", ...browser });
      await start();
      expect(addPushSubscription).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "https://push.example/new" }));
    }
  );

  test("off here: registers nothing", async () => {
    localStorage.removeItem("pushUser");
    const fake = installFakePush({ permission: "granted" });
    await start();
    expect(fake.serviceWorker.register).not.toHaveBeenCalled();
    expect(addPushSubscription).not.toHaveBeenCalled();
  });

  test("turned on by someone else, whose login ran out: ends it, the new user isn't signed up", async () => {
    localStorage.setItem("pushUser", "ging");
    const fake = installFakePush({ permission: "granted", subscribed: true });
    await start();
    expect(fake.subscription).toBeNull();
    expect(addPushSubscription).not.toHaveBeenCalled();
  });
});

test("blocked and allowed again in the settings: back in the app this device is signed up anew", async () => {
  const fake = installFakePush({ permission: "granted", subscribed: true });
  await start();
  const comeBack = () => act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await comeBack();
  expect(addPushSubscription).toHaveBeenCalledTimes(1); // nothing to do

  fake.subscription = null;
  fake.Notification.permission = "denied";
  await comeBack();
  fake.Notification.permission = "granted";
  await comeBack();
  expect(addPushSubscription).toHaveBeenCalledTimes(2);
  expect(fake.subscription.endpoint).toBe("https://push.example/new");
});

test("opening the app, and coming back to it, closes the shown notifications", async () => {
  const fake = installFakePush();
  const first = { close: jest.fn() };
  fake.shown = [first];
  await start();
  expect(first.close).toHaveBeenCalled();

  const second = { close: jest.fn() };
  fake.shown = [second];
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(second.close).toHaveBeenCalled();
});

test("goes where a tapped notification leads", async () => {
  const fake = installFakePush();
  await start();
  act(() => fake.listeners.message({ data: { type: "open", url: "/friends/crew" } }));
  expect(screen.getByTestId("path")).toHaveTextContent("/friends/crew");
});

test("on that page already: it loads again", async () => {
  const fake = installFakePush();
  await start();
  const tap = () => act(() => fake.listeners.message({ data: { type: "open", url: "/friends/manage" } }));
  tap();
  setKept(FRIENDS_KEY, { friends: [], incoming: [], outgoing: [] });
  tap();
  expect(getKept(FRIENDS_KEY)).toBeUndefined();
});

describe("logout", () => {
  test("removes the device with the tokens there were, in the browser too", async () => {
    const fake = installFakePush({ permission: "granted", subscribed: true });
    await start();
    await act(async () => auth.logout());
    expect(removePushSubscriptionAs).toHaveBeenCalledWith(
      { access: "access", refresh: "refresh" }, "https://push.example/old"
    );
    expect(fake.subscription).toBeNull();
    expect(localStorage.getItem("pushUser")).toBeNull();
  });

  test.each([
    ["never answers", () => new Promise(() => {})],
    ["fails", () => Promise.reject(new Error("offline"))],
  ])("doesn't wait when the browser %s", async (_, getRegistration) => {
    const fake = installFakePush({ permission: "granted", subscribed: true });
    await start();
    fake.serviceWorker.getRegistration.mockImplementation(getRegistration);
    act(() => auth.logout());
    expect(auth.isAuthenticated).toBe(false);
    expect(localStorage.getItem("token")).toBeNull();
    await act(async () => {});
  });

  test("the server can't be reached: the browser's subscription ends all the same", async () => {
    const fake = installFakePush({ permission: "granted", subscribed: true });
    removePushSubscriptionAs.mockRejectedValue(new Error("offline"));
    await start();
    await act(async () => auth.logout());
    expect(fake.subscription).toBeNull();
  });
});

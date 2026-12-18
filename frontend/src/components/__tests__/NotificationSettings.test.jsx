import { act, fireEvent, render, screen } from "@testing-library/react";
import { addPushSubscription, getPush, removePushSubscription, updatePushSettings } from "../../api";
import { PUBLIC_KEY, KEY_BYTES, installFakePush, removeFakePush } from "../../test/fakePush";
import NotificationSettings from "../NotificationSettings";

const mockToast = jest.fn();
jest.mock("../../hooks/use-toast", () => ({ useToast: () => ({ toast: mockToast }) }));
jest.mock("../../api");
jest.mock("../../contexts/AuthContext", () => ({ useAuth: () => ({ username: "noah", isAuthenticated: true }) }));

const server = (props) => ({
  available: true, public_key: PUBLIC_KEY, settings: { comments: true, requests: true, reactions: false }, ...props,
});
const mainSwitch = () => screen.getByRole("switch", { name: "Notifications" });
const kindSwitch = (name) => screen.getByRole("switch", { name });
const tap = (element) => act(async () => { fireEvent.click(element); });
const show = () => act(async () => { render(<NotificationSettings />); });
const asOnHere = () => {
  localStorage.setItem("pushUser", "noah");
  return installFakePush({ permission: "granted", subscribed: true });
};
const setUserAgent = (value) => Object.defineProperty(navigator, "userAgent", { value, configurable: true });

beforeEach(() => {
  jest.resetAllMocks();
  localStorage.clear();
  getPush.mockResolvedValue(server());
  addPushSubscription.mockResolvedValue(server());
  updatePushSettings.mockResolvedValue(server());
  removePushSubscription.mockResolvedValue();
});
afterEach(() => {
  removeFakePush();
  delete navigator.userAgent;
  delete navigator.standalone;
});

test("a browser without push: no row, no request", async () => {
  await show();
  expect(screen.queryByText("Notifications")).not.toBeInTheDocument();
  expect(getPush).not.toHaveBeenCalled();
});

test("server without keys: no row", async () => {
  installFakePush();
  getPush.mockResolvedValue(server({ available: false, public_key: null }));
  await show();
  expect(screen.queryByText("Notifications")).not.toBeInTheDocument();
});

test("iPhone in a browser tab: says to add it to the Home Screen, no switch", async () => {
  setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
  await show();
  expect(screen.getByRole("status")).toHaveTextContent("Add FitApp to your Home Screen first");
  expect(screen.queryByRole("switch")).not.toBeInTheDocument();
});

test("the prompt comes only from the tap; then the device is registered and the kinds appear", async () => {
  const fake = installFakePush();
  await show();
  expect(mainSwitch()).not.toBeChecked();
  expect(fake.Notification.requestPermission).not.toHaveBeenCalled();
  expect(fake.serviceWorker.register).not.toHaveBeenCalled();

  await tap(mainSwitch());
  expect(fake.serviceWorker.register).toHaveBeenCalledWith("/sw.js");
  const options = fake.pushManager.subscribe.mock.calls[0][0];
  expect(options.userVisibleOnly).toBe(true);
  expect([...options.applicationServerKey]).toEqual(KEY_BYTES);
  expect(addPushSubscription).toHaveBeenCalledWith({
    endpoint: "https://push.example/new", keys: { p256dh: "p", auth: "a" }, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  expect(mainSwitch()).toBeChecked();
  expect(kindSwitch("Comments")).toBeChecked();
  expect(kindSwitch("Requests and invitations")).toBeChecked();
  expect(kindSwitch("Reactions")).not.toBeChecked();
});

test("says that it is turning on; a second tap does nothing", async () => {
  const fake = installFakePush();
  let allow;
  fake.Notification.requestPermission.mockReturnValue(new Promise((resolve) => { allow = resolve; }));
  await show();
  await tap(mainSwitch());
  expect(screen.getByRole("status")).toHaveTextContent("Turning on…");
  await tap(mainSwitch());
  expect(fake.Notification.requestPermission).toHaveBeenCalledTimes(1);
  fake.Notification.permission = "granted";
  await act(async () => allow("granted"));
  expect(mainSwitch()).toBeChecked();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("prompt closed without an answer: just off again", async () => {
  installFakePush({ answer: "default" });
  await show();
  await tap(mainSwitch());
  expect(mainSwitch()).not.toBeChecked();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(addPushSubscription).not.toHaveBeenCalled();
});

test("not allowed: says where to change it, keeps the switch, and notices when it was allowed there", async () => {
  const fake = installFakePush({ answer: "denied" });
  await show();
  await tap(mainSwitch());
  expect(screen.getByRole("status")).toHaveTextContent("Blocked on this device");
  expect(mainSwitch()).not.toBeChecked();

  fake.Notification.permission = "granted";
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("blocked on an iPhone: the way through its settings", async () => {
  setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
  installFakePush({ permission: "denied" });
  await show();
  expect(screen.getByRole("status")).toHaveTextContent("Settings > Notifications > FitApp");
});

test.each([
  ["fails", () => addPushSubscription.mockRejectedValue(new Error("offline"))],
  ["answers that it's off", () => addPushSubscription.mockResolvedValue(server({ available: false }))],
])("registering %s: off, with a hint, and nothing stays subscribed", async (_, arrange) => {
  const fake = installFakePush();
  arrange();
  await show();
  await tap(mainSwitch());
  expect(mainSwitch()).not.toBeChecked();
  expect(screen.getByRole("status")).toHaveTextContent("That didn’t work");
  expect(fake.subscription).toBeNull();
});

test("turning off ends it in the browser and on the server, also when the server can't be reached", async () => {
  const fake = asOnHere();
  removePushSubscription.mockRejectedValue(new Error("offline"));
  await show();
  expect(mainSwitch()).toBeChecked();
  await tap(mainSwitch());
  expect(removePushSubscription).toHaveBeenCalledWith("https://push.example/old");
  expect(fake.subscription).toBeNull();
  expect(mainSwitch()).not.toBeChecked();
  expect(screen.queryByRole("switch", { name: "Comments" })).not.toBeInTheDocument();
});

test("turning off fails in the browser and on the server: still on, with a hint", async () => {
  const fake = asOnHere();
  fake.subscription.unsubscribe.mockResolvedValue(false);
  removePushSubscription.mockRejectedValue(new Error("offline"));
  await show();
  await tap(mainSwitch());
  expect(mainSwitch()).toBeChecked();
  expect(screen.getByRole("status")).toHaveTextContent("That didn’t work");
});

test("a kind is saved at once; a failed save goes back with a toast", async () => {
  asOnHere();
  await show();
  await tap(kindSwitch("Reactions"));
  expect(updatePushSettings).toHaveBeenCalledWith({ reactions: true });
  expect(kindSwitch("Reactions")).toBeChecked();

  updatePushSettings.mockRejectedValue(new Error("offline"));
  await tap(kindSwitch("Comments"));
  expect(kindSwitch("Comments")).toBeChecked();
  expect(kindSwitch("Reactions")).toBeChecked();
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save comments" }));
});

test("settings that don't load can be tried again", async () => {
  installFakePush();
  getPush.mockRejectedValueOnce(new Error("offline"));
  await show();
  await tap(screen.getByRole("button", { name: "Retry" }));
  expect(mainSwitch()).toBeInTheDocument();
});

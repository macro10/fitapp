import fs from "fs";
import path from "path";

const source = fs.readFileSync(path.join(__dirname, "../../public/sw.js"), "utf8");
const ORIGIN = "https://fit.example";

/** Runs public/sw.js against a faked worker scope; `fire` calls a handler and waits for what it asked to wait for. */
function startWorker(pages = []) {
  const handlers = {};
  const scope = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (name, handler) => { handlers[name] = handler; },
    registration: { showNotification: jest.fn().mockResolvedValue() },
    clients: { matchAll: jest.fn().mockResolvedValue(pages), openWindow: jest.fn().mockResolvedValue() },
  };
  new Function("self", source)(scope); // eslint-disable-line no-new-func
  const fire = async (name, event) => {
    let work;
    handlers[name]({ ...event, waitUntil: (promise) => { work = promise; } });
    await work;
  };
  const push = (message) => fire("push", { data: message && { json: () => message } });
  const tap = async (url) => {
    const notification = { close: jest.fn(), data: { url } };
    await fire("notificationclick", { notification });
    return notification;
  };
  return { handlers, scope, fire, push, tap };
}

function page(url, props) {
  const self = { url: ORIGIN + url, visibilityState: "hidden", postMessage: jest.fn(), ...props };
  self.focus = self.focus || jest.fn().mockResolvedValue(self);
  return self;
}

test("only handles push and notificationclick: no fetch, so no cache", () => {
  expect(Object.keys(startWorker().handlers).sort()).toEqual(["notificationclick", "push"]);
  expect(source).not.toMatch(/caches/);
});

describe("push", () => {
  test("shows the message; one with the same tag replaces it and sounds again", async () => {
    const { scope, push } = startWorker();
    await push({ title: "FitApp", body: "Ging wants to be friends", url: "/friends/manage", tag: "request-1" });
    expect(scope.registration.showNotification).toHaveBeenCalledWith("FitApp", expect.objectContaining({
      body: "Ging wants to be friends", tag: "request-1", renotify: true, data: { url: "/friends/manage" },
    }));
  });

  test("without a tag it doesn't ask to sound again (the browser would refuse it)", async () => {
    const { scope, push } = startWorker();
    await push({ body: "Hi", url: "/friends" });
    expect(scope.registration.showNotification.mock.calls[0][1]).not.toHaveProperty("renotify");
  });

  test.each([["no data", undefined], ["unreadable data", { json: () => { throw new SyntaxError(); } }], ["null", { json: () => null }]])(
    "%s: still shows something",
    async (_, data) => {
      const { scope, fire } = startWorker();
      await fire("push", { data });
      expect(scope.registration.showNotification).toHaveBeenCalledWith("FitApp", expect.objectContaining({ data: { url: "/" } }));
    }
  );
});

describe("tap", () => {
  test("no open window: opens the app there, and closes the notification", async () => {
    const { scope, tap } = startWorker();
    const notification = await tap("/friends/workouts/5");
    expect(notification.close).toHaveBeenCalled();
    expect(scope.clients.openWindow).toHaveBeenCalledWith("/friends/workouts/5");
  });

  test("open window: brings the visible one to the front and tells it where to go", async () => {
    const hidden = page("/");
    const visible = page("/progress", { visibilityState: "visible" });
    const { scope, tap } = startWorker([hidden, visible]);
    await tap("/friends/crew");
    expect(visible.focus).toHaveBeenCalled();
    expect(visible.postMessage).toHaveBeenCalledWith({ type: "open", url: "/friends/crew" });
    expect(hidden.focus).not.toHaveBeenCalled();
    expect(scope.clients.openWindow).not.toHaveBeenCalled();
  });

  test("a window of the admin isn't the app", async () => {
    const admin = page("/admin/", { visibilityState: "visible" });
    const { scope, tap } = startWorker([admin]);
    await tap("/friends");
    expect(admin.focus).not.toHaveBeenCalled();
    expect(scope.clients.openWindow).toHaveBeenCalledWith("/friends");
  });

  test("a window that can't be focused: opens a new one", async () => {
    const { scope, tap } = startWorker([page("/", { focus: jest.fn().mockRejectedValue(new Error("gone")) })]);
    await tap("/friends");
    expect(scope.clients.openWindow).toHaveBeenCalledWith("/friends");
  });

  test.each([
    "https://evil.example/", "//evil.example/x", "/\\evil.example", "//", "javascript:alert(1)", "friends",
    "/admin/", "/api/docs/", "/friends/../admin/", "/%2e%2e/api/", "", null, undefined, 5,
  ])("%p isn't a path of the app: opens Home", async (url) => {
    const { scope, tap } = startWorker();
    await tap(url);
    expect(scope.clients.openWindow).toHaveBeenCalledWith("/");
  });
});

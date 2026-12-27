import fs from "fs";
import path from "path";
import ROUTES from "./healthRoutes.json";
import {
  apiRoutePattern, configureHealthSignals, countScreen, flushScreens, healthSignalsOn, reportApiError, reportError,
  routePattern, startHealthSignals, endHealthSession,
} from "./healthSignals";

let send;
beforeEach(() => {
  send = jest.fn();
  localStorage.setItem("token", "t");
  configureHealthSignals({ enabled: true, send });
  window.history.replaceState(null, "", "/workouts/12?x=1");
});
afterEach(() => {
  configureHealthSignals();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("the route list is the server's list", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../../backend/health/routes.py"), "utf8");
  const tuple = source.match(/FRONTEND_ROUTES = \(([\s\S]*?)\n\)/)[1];
  const server = Array.from(tuple.matchAll(/'([^']+)'/g), (m) => m[1]);
  expect(server.length).toBeGreaterThan(10);
  expect(ROUTES).toEqual(server);
});

test("route patterns never carry ids, tokens or queries", () => {
  expect(routePattern("/")).toBe("/");
  expect(routePattern("/workouts/12")).toBe("/workouts/:id");
  expect(routePattern("/workouts/12/summary/")).toBe("/workouts/:id/summary");
  expect(routePattern("/invite/AbC-123_secret?x=1#y")).toBe("/invite/:token");
  expect(routePattern("/goals/new")).toBe("/goals/new");
  expect(routePattern("/goals/7")).toBe("/goals/:id");
  expect(routePattern("/log/d1/exercise/k2")).toBe("/log/:draftId/exercise/:itemKey");
  expect(routePattern("/nowhere/9")).toBe("other");
  expect(routePattern(undefined)).toBe("other");
  ROUTES.forEach((route) => expect(routePattern(route)).toBe(route));
});

test("API route patterns keep plain words only", () => {
  expect(apiRoutePattern("workouts/12/?summary=1")).toBe("/api/workouts/:id/");
  expect(apiRoutePattern("/exercises/5/history/?limit=20")).toBe("/api/exercises/:id/history/");
  expect(apiRoutePattern("invite-link/SeCrEt/redeem/")).toBe("/api/invite-link/:token/redeem/");
  expect(apiRoutePattern("invite-link/secretword/redeem/")).toBe("/api/invite-link/:token/redeem/");
  expect(apiRoutePattern("invite-link/reset/")).toBe("/api/invite-link/reset/");
  expect(apiRoutePattern("http://host:8000/api/feed/?page=2")).toBe("/api/feed/");
  expect(apiRoutePattern("friends/Some.User/")).toBe("/api/friends/:id/");
  expect(apiRoutePattern(undefined)).toBe("/api/");
});

test("an error is reported with its own message, stack and the route pattern", () => {
  const error = new Error("boom");
  reportError({ kind: "render", error });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith("errors/", { kind: "render", message: "boom", route: "/workouts/:id", stack: error.stack });
});

test("the same message is sent once and the 11th distinct error is not sent", () => {
  reportError({ error: new Error("same") });
  reportError({ error: new Error("same") });
  expect(send).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 12; i += 1) reportError({ error: new Error(`distinct ${i}`) });
  expect(send).toHaveBeenCalledTimes(10);
});

test("long messages and stacks are cut", () => {
  const error = new Error("m".repeat(500));
  error.stack = "s ".repeat(2500);
  reportError({ error });
  const body = send.mock.calls[0][1];
  expect(body.message).toHaveLength(300);
  expect(body.stack).toHaveLength(4000);
});

describe("API failures", () => {
  const failure = (url, status, extra = {}) => ({ config: { url, method: "get" }, response: status ? { status, data: { secret: "x" } } : undefined, message: `Request failed ${url}`, ...extra });

  test("5xx and network failures are reported by method, API pattern and status", () => {
    reportApiError(failure("workouts/12/?summary=1", 503));
    reportApiError(failure("exercises/5/records/"));
    expect(send.mock.calls.map(([, body]) => body)).toEqual([
      { kind: "network", message: "GET /api/workouts/:id/ answered 503", route: "/workouts/:id", status: 503 },
      { kind: "network", message: "GET /api/exercises/:id/records/ did not answer", route: "/workouts/:id" },
    ]);
  });

  test("400, 401, 403, 404, cancelled calls and health calls send nothing", () => {
    [400, 401, 403, 404].forEach((status) => reportApiError(failure("workouts/12/", status)));
    reportApiError(failure("workouts/", undefined, { code: "ERR_CANCELED" }));
    reportApiError(failure("health/errors/", 500));
    reportApiError(failure("/api/health/screens/"));
    reportApiError(undefined);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("screen counts", () => {
  test("are counted by pattern and flushed once", () => {
    countScreen("/workouts/12");
    countScreen("/workouts/13");
    countScreen("/invite/secret-token");
    countScreen("/");
    flushScreens();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("screens/", { views: [
      { route: "/workouts/:id", count: 2 }, { route: "/invite/:token", count: 1 }, { route: "/", count: 1 },
    ] });
    flushScreens();
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("signed out: dropped, nothing sent", () => {
    localStorage.removeItem("token");
    countScreen("/auth");
    flushScreens();
    localStorage.setItem("token", "t");
    flushScreens();
    expect(send).not.toHaveBeenCalled();
  });

  test("a failing transport is swallowed and the counts are dropped", () => {
    send.mockImplementation(() => { throw new Error("blocked"); });
    countScreen("/");
    expect(() => flushScreens()).not.toThrow();
    expect(() => reportError({ error: new Error("x") })).not.toThrow();
    flushScreens();
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("listeners", () => {
  let stop;
  beforeEach(() => { jest.useFakeTimers(); stop = startHealthSignals(); });
  afterEach(() => { stop(); jest.useRealTimers(); });

  test("a window error sends one report", () => {
    const event = new Event("error");
    event.error = new Error("window boom");
    window.dispatchEvent(event);
    window.dispatchEvent(event);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({ kind: "error", message: "window boom" });
  });

  test("an unhandled rejection sends one report; a rejected value that is not an Error is never sent itself", () => {
    const event = new Event("unhandledrejection");
    event.reason = new Error("rejected");
    window.dispatchEvent(event);
    const plain = new Event("unhandledrejection");
    plain.reason = "sam@example.com typed this";
    window.dispatchEvent(plain);
    const axiosError = new Event("unhandledrejection");
    axiosError.reason = Object.assign(new Error("Network Error"), { isAxiosError: true });
    window.dispatchEvent(axiosError);
    expect(send.mock.calls.map(([, body]) => [body.kind, body.message])).toEqual([
      ["rejection", "rejected"], ["rejection", "Unhandled rejection"],
    ]);
  });

  test("counts flush after 60 s and when the page is hidden", () => {
    countScreen("/");
    jest.advanceTimersByTime(59000);
    expect(send).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(send).toHaveBeenCalledTimes(1);
    countScreen("/analytics");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("switched off", () => {
  test("off in tests and with REACT_APP_HEALTH_SIGNALS=0, on otherwise", () => {
    expect(healthSignalsOn()).toBe(false);
    expect(healthSignalsOn({ NODE_ENV: "production", REACT_APP_HEALTH_SIGNALS: "0" })).toBe(false);
    expect(healthSignalsOn({ NODE_ENV: "production" })).toBe(true);
    expect(healthSignalsOn({ NODE_ENV: "development" })).toBe(false);
    expect(healthSignalsOn({})).toBe(false);
  });

  test("by default nothing is sent or listened to", () => {
    configureHealthSignals();
    const fetchBefore = global.fetch;
    global.fetch = jest.fn();
    const stop = startHealthSignals();
    reportError({ error: new Error("x") });
    reportApiError({ config: { url: "workouts/" } });
    countScreen("/");
    flushScreens();
    window.dispatchEvent(new Event("unhandledrejection"));
    stop();
    expect(global.fetch).not.toHaveBeenCalled();
    global.fetch = fetchBefore;
  });

  test("the real transport posts with the token and swallows a failed call", async () => {
    const fetchBefore = global.fetch;
    global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
    configureHealthSignals({ enabled: true });
    reportError({ error: new Error("x") });
    await Promise.resolve();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/health\/errors\/$/);
    expect(options).toMatchObject({ method: "POST", keepalive: true });
    expect(options.headers.Authorization).toBe("Bearer t");
    global.fetch = fetchBefore;
  });
});

describe("a session's signals stay with its user", () => {
  const sentAs = [];
  beforeEach(() => {
    sentAs.length = 0;
    send.mockImplementation((path, body) => sentAs.push([localStorage.getItem("token"), path, body]));
  });

  test("ending the session sends the counts with the leaving user's token; the next user sends only their own", () => {
    localStorage.setItem("token", "token-a");
    countScreen("/analytics");
    countScreen("/workouts/12");
    endHealthSession(); // logout calls this while the tokens are still there
    localStorage.setItem("token", "token-b");
    countScreen("/");
    flushScreens();
    expect(sentAs).toEqual([
      ["token-a", "screens/", { views: [{ route: "/analytics", count: 1 }, { route: "/workouts/:id", count: 1 }] }],
      ["token-b", "screens/", { views: [{ route: "/", count: 1 }] }],
    ]);
  });

  test("ending the session forgets which errors were reported", () => {
    reportError({ error: new Error("boom") });
    reportError({ error: new Error("boom") });
    endHealthSession();
    reportError({ error: new Error("boom") });
    expect(send.mock.calls.filter(([path]) => path === "errors/")).toHaveLength(2);
  });

  test("a screen entered signed out drops what was counted before (a logout that skipped the app's own)", () => {
    localStorage.setItem("token", "token-a");
    countScreen("/analytics");
    localStorage.removeItem("token");
    countScreen("/auth");
    localStorage.setItem("token", "token-b");
    countScreen("/");
    flushScreens();
    expect(sentAs).toEqual([["token-b", "screens/", { views: [{ route: "/", count: 1 }] }]]);
  });
});

describe("what leaves the browser is scrubbed", () => {
  test("message and stack", () => {
    const error = new SyntaxError("Unexpected token 'b', \"bob@example.com\"... is not valid JSON");
    error.stack = `SyntaxError: ${error.message}\n    at parse (https://fit.example/static/js/main.js?v=Zed9:1:2)`;
    reportError({ error });
    const body = send.mock.calls[0][1];
    expect(body.message).toBe("Unexpected token [redacted], [redacted]... is not valid JSON");
    expect(body.stack).toBe(`SyntaxError: ${body.message}\n    at parse (/static/js/main.js)`);
  });
});

describe("calls that are not app faults", () => {
  const config = { url: "workouts/", method: "get" };
  afterEach(() => Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true }));

  test("a cancelled or aborted call is not reported", () => {
    reportApiError({ config, code: "ERR_CANCELED" });
    reportApiError({ config, name: "CanceledError" });
    reportApiError({ config, name: "AbortError" });
    reportApiError({ config, __CANCEL__: true });
    reportApiError({ config: { ...config, signal: { aborted: true } } });
    expect(send).not.toHaveBeenCalled();
  });

  test("a failure while the browser is offline is not reported", () => {
    Object.defineProperty(window.navigator, "onLine", { value: false, configurable: true });
    reportApiError({ config });
    reportApiError({ config, response: { status: 503 } });
    expect(send).not.toHaveBeenCalled();
    Object.defineProperty(window.navigator, "onLine", { value: true, configurable: true });
    reportApiError({ config });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

test("a screen entered right after logout, while the leaving user's token is still stored, is not counted", () => {
  const sentAs = [];
  send.mockImplementation((path, body) => sentAs.push([localStorage.getItem("token"), body.views]));
  localStorage.setItem("token", "token-a");
  countScreen("/analytics");
  endHealthSession();
  countScreen("/auth"); // logout's redirect is counted before the token is removed
  localStorage.setItem("token", "token-b");
  countScreen("/");
  flushScreens();
  expect(sentAs).toEqual([["token-a", [{ route: "/analytics", count: 1 }]], ["token-b", [{ route: "/", count: 1 }]]]);
});

describe("a huge error text costs no time", () => {
  test("200 000 adversarial characters are cut before they are scrubbed", () => {
    const hard = ["a-", "\"", "'a ", "\u201c", "a.", "a@"].map((piece) => piece.repeat(200000 / piece.length));
    hard.forEach((text, i) => {
      const error = new Error(text);
      error.stack = text;
      const started = performance.now();
      reportError({ kind: `kind${i}`, error });
      expect([i, performance.now() - started < 1000]).toEqual([i, true]);
    });
    expect(send).toHaveBeenCalledTimes(hard.length);
    send.mock.calls.forEach(([, body]) => {
      expect(body.message.length).toBeLessThanOrEqual(300);
      expect(body.stack.length).toBeLessThanOrEqual(4000);
    });
  });
});

describe("a text that is cut before the scrub", () => {
  const ROOM = { message: 1200, stack: 4000 };
  // [the text with the secret, the part that must not stay]
  const SECRETS = [
    ["jane.doe@example.com", "jane.doe@example.com"],
    ["зоя.bób@почта.рф", "зоя.bób@почта.рф"],
    ["eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.c2lnbmF0dXJl", "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.c2lnbmF0dXJl"],
    ["a1b2c3d4e5f6g7h8i9", "a1b2c3d4e5f6g7h8i9"],
    ["/invite/Sup3rSecretTok", "Sup3rSecretTok"],
    ["\"Squat day with Jane\"", "Squat day with Jane"],
    ["'Squat day with Jane'", "Squat day with Jane"],
    ["\u201cSquat day with Jane\u201d", "Squat day with Jane"],
  ];
  const pieces = (secret) => Array.from({ length: secret.length - 3 }, (_, i) => secret.slice(i, i + 4));
  // Quoted filler in front: it shrinks to [redacted], so the place of the cut lands inside the final text
  const front = (length) => `No "${"w".repeat(length - 10)}" for `;
  const sent = (field, text) => {
    configureHealthSignals({ enabled: true, send });
    send.mockClear();
    const error = new Error(field === "message" ? text : "boom");
    error.stack = field === "stack" ? text : "";
    reportError({ error });
    return send.mock.calls[0][1][field];
  };

  test.each(["message", "stack"])("%s: no part of a secret on the cut stays, wherever the cut falls", (field) => {
    const left = [];
    SECRETS.forEach(([text, secret]) => {
      for (let at = 0; at <= text.length + 1; at += 1) {
        const result = sent(field, `${front(ROOM[field] - at)}${text} and then some more words`);
        expect(result).toMatch(/^No \[redacted\] for /);
        if (pieces(secret).some((piece) => result.includes(piece))) left.push([at, result]);
      }
    });
    expect(left).toEqual([]);
  });

  test.each(["message", "stack"])("%s: only a text that really was cut loses its last word", (field) => {
    const fits = `${front(ROOM[field] - 9)}last word`;
    expect(fits).toHaveLength(ROOM[field]);
    expect(sent(field, fits)).toBe("No [redacted] for last word");
    expect(sent(field, `${fits}s`)).toBe("No [redacted] for last [redacted]");
    expect(sent(field, "w".repeat(ROOM[field] + 1))).toBe("[redacted]");
  });
});

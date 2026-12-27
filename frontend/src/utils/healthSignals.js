// Health signals: private error reports and screen counts for our own server (no third party).
// Rules: nothing here may throw, retry, or show anything; routes leave as patterns only, never a URL with ids,
// tokens or a query string in it; messages are an error's own text or fixed words, never built from user data,
// and scrubbed here before they leave the browser; one user's counts never outlive their session.
import { cut, scrub } from "./healthScrub";
import ROUTES from "./healthRoutes.json"; // the same list as backend/health/routes.py (a test compares them)

export const OTHER = "other";
export const MAX_ERRORS_PER_LOAD = 10;
export const FLUSH_MS = 60000;
const MESSAGE_MAX = 300;
const STACK_MAX = 4000;
// Cut, scrub, cut again: the scrub never sees more than this, whatever an error carries
const clean = (text, max, room = max) => scrub(cut(String(text), room)).slice(0, max);

/** Production builds only (not `npm start`, not tests), unless switched off with REACT_APP_HEALTH_SIGNALS=0. */
export const healthSignalsOn = (env = process.env) => env.NODE_ENV === "production" && env.REACT_APP_HEALTH_SIGNALS !== "0";

const matchers = ROUTES.filter((pattern) => pattern.includes(":"))
  .sort((a, b) => a.split(":").length - b.split(":").length)
  .map((pattern) => [pattern, new RegExp(`^${pattern.replace(/:\w+/g, "[^/]+")}$`)]);

const withoutTail = (value) => value.split("?")[0].split("#")[0];

/** The known screen pattern of a path ("/workouts/12" → "/workouts/:id"); anything else is "other". */
export function routePattern(pathname) {
  if (typeof pathname !== "string") return OTHER;
  let path = withoutTail(pathname.slice(0, 300)).trim();
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (ROUTES.includes(path)) return path;
  return matchers.find(([, regex]) => regex.test(path))?.[0] ?? OTHER;
}

/** The pattern of an API URL ("workouts/12/?summary=1" → "/api/workouts/:id/"): only plain words stay. */
export function apiRoutePattern(url) {
  if (typeof url !== "string") return "/api/";
  const path = withoutTail(url).replace(/^[a-z]+:\/\/[^/]+/i, "").replace(/^\/?(api\/)?/, "");
  const parts = path.split("/").filter(Boolean).slice(0, 8).map((part, i, all) => {
    if (all[i - 1] === "invite-link" && part !== "reset") return ":token";
    return /^[a-z][a-z-]{0,29}$/.test(part) ? part : ":id";
  });
  return parts.length ? `/api/${parts.join("/")}/` : "/api/";
}

function post(path, body) {
  const token = localStorage.getItem("token");
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  // fetch, not the axios client: its interceptor must never see (and report) a failing health call
  fetch(`${process.env.REACT_APP_API_URL}/api/health/${path}`, { method: "POST", keepalive: true, headers, body: JSON.stringify(body) })
    .catch(() => {});
}

let enabled = healthSignalsOn();
let send = post;
let reported = new Set();
let screens = new Map();
let leftToken = null; // the token of the user who logged out; it stays stored a moment longer

/** For tests: switch on with a fake transport, or back to the defaults; always starts a new "page load". */
export function configureHealthSignals({ enabled: on = healthSignalsOn(), send: transport = post } = {}) {
  enabled = on;
  send = transport;
  reported = new Set();
  screens = new Map();
  leftToken = null;
}

const currentRoute = () => routePattern(window.location.pathname);

/**
 * Report one error: `error` (its own message and stack) or a fixed `message`. At most 10 a page load, the same
 * message once.
 */
export function reportError({ kind = "error", error, message, status } = {}) {
  try {
    if (!enabled) return;
    const text = clean((error instanceof Error ? error.message : message) || "Unknown error", MESSAGE_MAX, 4 * MESSAGE_MAX);
    const key = `${kind}|${text}`;
    if (reported.has(key) || reported.size >= MAX_ERRORS_PER_LOAD) return;
    reported.add(key);
    const body = { kind, message: text, route: currentRoute() };
    if (error instanceof Error && typeof error.stack === "string") body.stack = clean(error.stack, STACK_MAX);
    if (Number.isInteger(status)) body.status = status;
    send("errors/", body);
  } catch {
    // telemetry never breaks the app
  }
}

// Not app faults: a call the app or the browser gave up (axios cancel, AbortController), or one made while offline
const cancelled = (error) => error.code === "ERR_CANCELED" || error.name === "CanceledError" || error.name === "AbortError"
  || error.__CANCEL__ === true || error.config?.signal?.aborted === true;
const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** A failed axios call: network failures and 5xx only, named by method and API route pattern. */
export function reportApiError(error) {
  try {
    if (!enabled) return;
    const config = error?.config;
    if (!config || cancelled(error) || offline()) return;
    const status = error.response?.status;
    if (status && status < 500) return;
    const route = apiRoutePattern(config.url);
    if (route.startsWith("/api/health/")) return;
    const call = `${String(config.method || "get").toUpperCase().replace(/[^A-Z]/g, "")} ${route}`;
    reportError({ kind: "network", message: status ? `${call} answered ${status}` : `${call} did not answer`, status });
  } catch {
    // telemetry never breaks the app
  }
}

/** Count one screen entry by its route pattern. */
export function countScreen(pathname) {
  try {
    if (!enabled) return;
    const token = localStorage.getItem("token");
    if (!token || token === leftToken) { // signed out: not counted, and nothing counted before may wait for the next user
      screens = new Map();
      return;
    }
    const route = routePattern(pathname);
    screens.set(route, (screens.get(route) || 0) + 1);
  } catch {
    // telemetry never breaks the app
  }
}

/** Send the counted screens and forget them, whether or not they arrive. Signed-out counts are dropped. */
export function flushScreens() {
  try {
    if (!enabled || screens.size === 0) return;
    const views = Array.from(screens, ([route, count]) => ({ route, count }));
    screens = new Map();
    if (!localStorage.getItem("token")) return;
    send("screens/", { views });
  } catch {
    // telemetry never breaks the app
  }
}

/**
 * The user is leaving (logout calls this first, while the tokens are still there): their counts go out under their
 * own token and the error memory of this page load is forgotten, so nothing of theirs waits for the next user.
 */
export function endHealthSession() {
  flushScreens();
  reported = new Set();
  try {
    leftToken = localStorage.getItem("token");
  } catch {
    // telemetry never breaks the app
  }
}

/** Listen for uncaught errors and flush screen counts every minute and when the page is hidden. Returns a stop function. */
export function startHealthSignals() {
  if (!enabled) return () => {};
  // A thrown or rejected value that is not an Error may be user data: fixed words instead
  const onError = (event) => reportError({ kind: "error", error: event?.error, message: "Script error" });
  const onRejection = (event) => {
    const reason = event?.reason;
    if (reason?.isAxiosError) return; // the API client reports its own failures
    reportError({ kind: "rejection", error: reason, message: "Unhandled rejection" });
  };
  const onVisibility = () => { if (document.visibilityState === "hidden") flushScreens(); };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  document.addEventListener("visibilitychange", onVisibility);
  const timer = setInterval(flushScreens, FLUSH_MS);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    document.removeEventListener("visibilitychange", onVisibility);
    clearInterval(timer);
  };
}

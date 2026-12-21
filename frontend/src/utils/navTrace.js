// Nav trace (hidden, off by default): the last 300 navigation events, copied as plain text when the user is asked
// for one, so iPhone-only back glitches come with evidence. Only navigation facts: event, time, path (no query),
// history index, scroll, app version. Never an API call, body weight, token or query value.
export const APP_VERSION = process.env.REACT_APP_VERSION || "dev";
export const TRACE_CAP = 300;
export const TRACE_KEY = "navTrace";
// While on, the events are mirrored to sessionStorage, so a reload (or iOS discarding the suspended app) keeps them
export const EVENTS_KEY = "navTraceEvents";
const TAPS_TO_TOGGLE = 7;
const TAP_GAP_MS = 1500;

const readOn = () => {
  try {
    return localStorage.getItem(TRACE_KEY) === "1";
  } catch {
    return false;
  }
};

// Routes with a secret in the path (App.jsx): the secret is masked, never recorded
const SECRET_PATHS = [[/^\/invite\/[^/]+/, "/invite/:token"]];
const safePath = (path) => SECRET_PATHS.reduce((p, [re, mask]) => p.replace(re, mask), String(path).split(/[?#]/)[0]);

let on = readOn();
let events = [];
const listeners = new Set();
let taps = { count: 0, at: 0 };

const saveEvents = () => {
  try {
    sessionStorage.setItem(EVENTS_KEY, JSON.stringify(events));
  } catch {
    // private mode or full: kept in memory only
  }
};
const forgetEvents = () => {
  try {
    sessionStorage.removeItem(EVENTS_KEY);
  } catch {
    // storage unavailable
  }
};
/** At load while on: the events of this tab's earlier page, then a "reload" line. */
function restoreEvents() {
  let kept = [];
  try {
    const parsed = JSON.parse(sessionStorage.getItem(EVENTS_KEY) || "[]");
    if (Array.isArray(parsed)) kept = parsed.filter((e) => e && typeof e.type === "string");
  } catch {
    kept = [];
  }
  if (!kept.length) return;
  events = kept.slice(-TRACE_CAP);
  traceNav("reload");
}

const onPageShow = (event) => traceNav("pageshow", { what: event.persisted ? "persisted" : "fresh" });
const onVisibility = () => traceNav("visibility", { what: document.visibilityState });

function listen() {
  const method = on ? "addEventListener" : "removeEventListener";
  window[method]("pageshow", onPageShow);
  document[method]("visibilitychange", onVisibility);
}
if (on) {
  restoreEvents();
  listen();
}

export const isNavTraceOn = () => on;

export function setNavTrace(next) {
  if (next === on) return;
  on = next;
  try {
    if (on) localStorage.setItem(TRACE_KEY, "1");
    else localStorage.removeItem(TRACE_KEY);
  } catch {
    // private mode: on for this page only
  }
  events = [];
  forgetEvents();
  listen();
  listeners.forEach((fn) => fn());
}

/** On logout: the kept events go; the trace stays on or off as it was. */
export function clearNavTrace() {
  events = [];
  forgetEvents();
  listeners.forEach((fn) => fn());
}

export function subscribeNavTrace(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Records one event while the trace is on; free when off. `path` defaults to the address bar's; `what` is our own word. */
export function traceNav(type, { path = window.location.pathname, what } = {}) {
  if (!on) return;
  events.push({
    t: Math.round(performance.now()),
    type,
    what: what == null ? null : String(what),
    path: safePath(path),
    idx: window.history.state?.idx ?? null,
    y: Math.round(window.scrollY || 0),
    v: APP_VERSION,
  });
  if (events.length > TRACE_CAP) events.splice(0, events.length - TRACE_CAP);
  saveEvents();
  queueMicrotask(() => listeners.forEach((fn) => fn())); // live event count on the Profile sheet
}

/** Number of events kept (the Profile sheet shows it while the trace is on). */
export const navTraceCount = () => events.length;

export function navTraceText() {
  const lines = events.map(({ t, type, what, path, idx, y, v }) =>
    [`${t}ms`, what ? `${type}(${what})` : type, path, `idx=${idx ?? "-"}`, `y=${y}`, `v=${v}`].join(" "));
  return [`FitApp nav trace, ${events.length} events`, ...lines].join("\n");
}

/** The Profile sheet's version line: 7 taps in a row (each within 1.5 s of the last) turn the trace on or off. */
export function tapVersionLine(now = Date.now()) {
  taps = { count: now - taps.at <= TAP_GAP_MS ? taps.count + 1 : 1, at: now };
  if (taps.count < TAPS_TO_TOGGLE) return;
  taps = { count: 0, at: 0 };
  setNavTrace(!on);
}

/** Tests only: the trace as a fresh page load would see it. */
export function resetNavTraceForTests() {
  if (on) {
    on = false;
    listen();
  }
  events = [];
  taps = { count: 0, at: 0 };
  on = readOn();
  if (on) listen();
}

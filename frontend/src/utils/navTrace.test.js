import { clearNavTrace, navTraceCount, navTraceText, resetNavTraceForTests, setNavTrace, tapVersionLine, traceNav, isNavTraceOn, TRACE_CAP } from "./navTrace";

const lines = () => navTraceText().split("\n").slice(1);

// A reload: the module evaluated again, as on a new page load in the same tab
const freshLoad = () => {
  let mod;
  jest.isolateModules(() => {
    mod = require("./navTrace");
  });
  return mod;
};
const stored = () => JSON.parse(sessionStorage.getItem("navTraceEvents"));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetNavTraceForTests();
});
afterEach(() => {
  jest.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  resetNavTraceForTests();
});

test("off by default and free when off: nothing recorded, nothing read, no listeners", () => {
  const now = jest.spyOn(performance, "now");
  const add = jest.spyOn(window, "addEventListener");
  resetNavTraceForTests();
  traceNav("push", { path: "/friends" });
  window.dispatchEvent(new Event("pageshow"));
  expect(isNavTraceOn()).toBe(false);
  expect(lines()).toEqual([]);
  expect(now).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalledWith("pageshow", expect.anything());
});

test("localStorage navTrace=1 turns it on at load", () => {
  localStorage.setItem("navTrace", "1");
  resetNavTraceForTests();
  expect(isNavTraceOn()).toBe(true);
});

test("records events in order with path, index, scroll and version; query strings stripped", () => {
  setNavTrace(true);
  traceNav("push", { path: "/friends?q=private#x" });
  traceNav("overlay-open", { path: "/friends", what: "Sheet" });
  traceNav("pop", { path: "/" });
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  document.dispatchEvent(new Event("visibilitychange"));
  const got = lines();
  expect(got.map((l) => l.split(" ")[1])).toEqual(["push", "overlay-open(Sheet)", "pop", "pageshow(persisted)", "visibility(visible)"]);
  expect(got[0]).toMatch(/^\d+ms push \/friends idx=- y=0 v=\S+$/);
  expect(navTraceText()).not.toMatch(/private|\?|#/);
});

test("keeps only the last 300 events", () => {
  setNavTrace(true);
  for (let i = 0; i < 350; i += 1) traceNav("push", { path: `/p${i}` });
  const got = lines();
  expect(got).toHaveLength(TRACE_CAP);
  expect(got[0]).toContain(" /p50 ");
  expect(got[299]).toContain(" /p349 ");
});

test("copied text holds navigation facts only, nothing personal", () => {
  localStorage.setItem("access", "secret-token");
  localStorage.setItem("weightUnit", "kg");
  setNavTrace(true);
  traceNav("push", { path: "/body-weight?weight=195" });
  traceNav("replace", { path: "/invite/abc?token=xyz" });
  traceNav("pageshow", { path: "/invite/Zq-9_secretLink/" });
  const text = navTraceText();
  expect(text).not.toMatch(/secret|token=|xyz|abc|Zq-9|195|weight=|kg/);
  expect(text).toContain(" /invite/:token idx=");
  for (const line of lines()) expect(line).toMatch(/^\d+ms [a-z-]+(\([\w-]+\))? \/\S* idx=\S+ y=\d+ v=\S+$/);
});

test("7 taps in a row on the version line toggle it; a pause starts the count again", () => {
  for (let i = 0; i < 6; i += 1) tapVersionLine(1000 + i * 300);
  expect(isNavTraceOn()).toBe(false);
  tapVersionLine(10000); // after a pause: tap 1 again
  for (let i = 1; i < 7; i += 1) tapVersionLine(10000 + i * 300);
  expect(isNavTraceOn()).toBe(true);
  expect(localStorage.getItem("navTrace")).toBe("1");
  for (let i = 0; i < 7; i += 1) tapVersionLine(20000 + i * 300);
  expect(isNavTraceOn()).toBe(false);
  expect(localStorage.getItem("navTrace")).toBeNull();
});

test("events survive a reload while on, followed by a reload line", () => {
  setNavTrace(true);
  traceNav("push", { path: "/friends" });
  traceNav("pop", { path: "/" });
  const fresh = freshLoad();
  const got = fresh.navTraceText().split("\n").slice(1);
  expect(got).toHaveLength(3);
  expect(got[0]).toMatch(/ push \/friends /);
  expect(got[1]).toMatch(/ pop \/ /);
  expect(got[2]).toMatch(/ms reload \//);
  fresh.setNavTrace(false);
});

test("turning it off forgets the kept events: a reload starts empty", () => {
  setNavTrace(true);
  traceNav("push", { path: "/friends" });
  setNavTrace(false);
  expect(sessionStorage.getItem("navTraceEvents")).toBeNull();
  sessionStorage.setItem("navTraceEvents", JSON.stringify([{ type: "push", path: "/x" }]));
  const fresh = freshLoad(); // off: nothing restored
  expect(fresh.navTraceCount()).toBe(0);
  localStorage.setItem("navTrace", "1");
  sessionStorage.clear();
  const again = freshLoad();
  expect(again.navTraceCount()).toBe(0); // on, nothing kept: no reload line
  again.setNavTrace(false);
});

test("logout clears the kept events and leaves the trace on", () => {
  setNavTrace(true);
  traceNav("push", { path: "/friends" });
  clearNavTrace();
  expect(navTraceCount()).toBe(0);
  expect(sessionStorage.getItem("navTraceEvents")).toBeNull();
  expect(isNavTraceOn()).toBe(true);
});

test("the kept copy holds the last 300 too, and a reload keeps the cap", () => {
  setNavTrace(true);
  for (let i = 0; i < TRACE_CAP + 50; i += 1) traceNav("push", { path: `/p${i}` });
  expect(stored()).toHaveLength(TRACE_CAP);
  expect(stored()[0].path).toBe("/p50");
  const fresh = freshLoad();
  expect(fresh.navTraceCount()).toBe(TRACE_CAP);
  expect(fresh.navTraceText().split("\n").pop()).toMatch(/ reload /);
  fresh.setNavTrace(false);
});

test("storage that refuses writes (private mode, full) never breaks the trace", () => {
  setNavTrace(true);
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("QuotaExceededError");
  });
  expect(() => traceNav("push", { path: "/friends" })).not.toThrow();
  expect(navTraceCount()).toBe(1);
});

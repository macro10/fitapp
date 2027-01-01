// What pages need to come back as they were left: their last answers, opened lists and scroll places.
// In memory only, so it ends with the app; cleared on login and logout so no other user ever sees it.

const PLACE_MAX_AGE_MS = 30 * 60 * 1000; // a page left longer ago starts at the top

const values = new Map(); // key -> last answer or opened state
const writtenBy = new Map(); // key -> order number of the write that put it there
const droppedAt = new Map(); // key -> order number of its last drop
const places = new Map(); // pathname + search -> { y, at }
const listeners = new Set();
let order = 0;
let clearedAt = 0;

const notify = () => listeners.forEach((listener) => listener());

const tooOld = (key, by) => by < clearedAt || by < (writtenBy.get(key) ?? 0);

function write(key, value, by) {
  if (tooOld(key, by)) return false;
  writtenBy.set(key, by);
  values.set(key, value);
  notify();
  return true;
}

export function subscribeKept(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The kept value, or undefined. */
export const getKept = (key) => values.get(key);

/** `next`: a value, or a function of the kept one. Requests already under way no longer replace it. */
export function setKept(key, next) {
  write(key, typeof next === "function" ? next(values.get(key)) : next, ++order);
}

/** Changes when everything is cleared, so late work of the previous user can tell that it is too late. */
export const keptSince = () => clearedAt;

/** For data that is plainly wrong now, e.g. after a workout is deleted. A page showing it loads again. */
export function dropKept(key) {
  droppedAt.set(key, order + 1);
  setKept(key, undefined);
}

export const keptKeysStartingWith = (prefix) => [...values.keys()].filter((key) => key.startsWith(prefix));

export const dropKeptStartingWith = (prefix) => keptKeysStartingWith(prefix).forEach(dropKept);

/** Changes with every drop, so an open page knows to load again. */
export const keptDrops = (key) => droppedAt.get(key) ?? 0;

/**
 * Call when a request starts; pass its answer to the returned function. Ignored if something newer was
 * kept; returns whether it was taken. */
export function startAnswer(key) {
  const by = ++order;
  return (answer) => write(key, answer, by);
}

/** As startAnswer, but the returned function only tells whether the answer would still be taken. */
export function startCheck(key) {
  const by = ++order;
  return () => !tooOld(key, by);
}

export function keepPlace(page, y, now = Date.now()) {
  places.set(page, { y, at: now });
}

/** Where the page was scrolled to when left, or 0 if unknown or too long ago. */
export function placeOf(page, now = Date.now()) {
  const place = places.get(page);
  return place && now - place.at <= PLACE_MAX_AGE_MS ? place.y : 0;
}

export const forgetPlace = (page) => places.delete(page);

export function clearKept() {
  values.clear();
  writtenBy.clear();
  places.clear();
  clearedAt = ++order;
  notify();
}

import { addPushSubscription, getPush, removePushSubscription, removePushSubscriptionAs } from "../api";
import { keptSince, startAnswer } from "./keptPages";

/** Kept answer of the server: { available, public_key, settings }. */
export const PUSH_KEY = "push";

// Who turned notifications on here. The browser's subscription doesn't say, and another user must not take it over.
const OWNER_KEY = "pushUser";
const ownerName = (username) => username || "";

const isSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * What this device allows: 'unsupported' | 'homeScreen' (iPhone and iPad have notifications only in an app on the
 * Home Screen) | 'blocked' | 'off' | 'on'
 */
export function deviceState(username) {
  if (!isSupported()) return isIOS() && !navigator.standalone ? "homeScreen" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const isOn = Notification.permission === "granted" && localStorage.getItem(OWNER_KEY) === ownerName(username);
  return isOn ? "on" : "off";
}

function toBytes(base64url) {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

const isSameKey = (buffer, key) => {
  const bytes = new Uint8Array(buffer);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
};

async function findSubscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return registration?.pushManager.getSubscription();
}

/** The browser's subscription for the server's key: the one there is, or a new one. */
async function subscribe(publicKey) {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const key = toBytes(publicKey);
  const existing = await pushManager.getSubscription();
  if (existing) {
    const usedKey = existing.options?.applicationServerKey;
    if (!usedKey || isSameKey(usedKey, key)) return existing;
    await existing.unsubscribe();
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

function timeZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return !zone || zone === "Etc/Unknown" ? "America/New_York" : zone; // the server refuses one it doesn't know
}

const register = (subscription) => addPushSubscription({ ...subscription.toJSON(), time_zone: timeZone() });

/** Asks the server and keeps the answer. */
export async function loadPush() {
  const keep = startAnswer(PUSH_KEY);
  const answer = await getPush();
  keep(answer);
  return answer;
}

/** Call it straight from the tap: phones show the permission prompt only then. Throws if it didn't work. */
export async function turnOnPush(username, publicKey) {
  const since = keptSince();
  if ((await Notification.requestPermission()) !== "granted") return;
  const subscription = await subscribe(publicKey);
  try {
    if (keptSince() !== since) throw new Error("Logged out meanwhile");
    const { available } = await register(subscription);
    if (!available || keptSince() !== since) throw new Error("Not registered");
    localStorage.setItem(OWNER_KEY, ownerName(username));
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

/** Ended in the browser is enough, so the server is only waited for if that didn't work. Throws if both failed. */
export async function turnOffPush() {
  const subscription = await findSubscription();
  if (subscription) {
    const removed = removePushSubscription(subscription.endpoint);
    removed.catch(() => {});
    const ended = await subscription.unsubscribe().catch(() => false);
    if (!ended) await removed;
  }
  localStorage.removeItem(OWNER_KEY);
}

/** On start and after login: loads the settings and, if it's on here, gives the server the device as it is now. */
export async function refreshPush(username) {
  if (deviceState(username) === "unsupported") return;
  const since = keptSince();
  if (isSupported() && localStorage.getItem(OWNER_KEY) !== ownerName(username)) {
    localStorage.removeItem(OWNER_KEY);
    await (await findSubscription())?.unsubscribe(); // left by someone whose login ran out
  }
  const { available, public_key: publicKey } = await loadPush();
  const isStillOn = () => keptSince() === since && deviceState(username) === "on";
  if (!available || !isStillOn()) return;
  const subscription = await subscribe(publicKey);
  if (isStillOn()) await register(subscription);
  else await subscription.unsubscribe();
}

/** Blocking notifications ends the browser's subscription; allowed again later, "on" needs a new one. */
export async function resumePush(username) {
  if (deviceState(username) === "on" && !(await findSubscription())) await refreshPush(username);
}

/** Those still shown are old news once the app is open. */
export async function closeNotifications() {
  if (!isSupported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const shown = (await registration?.getNotifications()) ?? [];
  shown.forEach((notification) => notification.close());
}

/**
 * Logging out ends it on this device. Call it before the tokens go; there's no need to wait for it and it never throws.
 */
export async function endPushOnLogout() {
  const tokens = { access: localStorage.getItem("token"), refresh: localStorage.getItem("refresh") };
  localStorage.removeItem(OWNER_KEY);
  if (!isSupported()) return;
  try {
    closeNotifications().catch(() => {});
    const subscription = await findSubscription();
    if (!subscription) return;
    await Promise.allSettled([removePushSubscriptionAs(tokens, subscription.endpoint), subscription.unsubscribe()]);
  } catch {
    // nothing more to do here: logging out goes on
  }
}

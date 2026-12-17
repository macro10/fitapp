/*
 * FitApp's service worker: shows notifications and opens the app from them. Nothing else, and never a cache or a fetch
 * handler: an update of the app must never be held back by it.
 */

const HOME = "/";

/** True for a page of the app: the admin and the API live at the same address but know nothing of it. */
function isAppPage(url) {
  return url.origin === self.location.origin && !/^\/(admin|api|static)(\/|$)/.test(url.pathname);
}

/** The path to open, or Home for anything that isn't a path of this app ("//other.site" isn't one either). */
function appPath(path) {
  if (typeof path !== "string" || !path.startsWith("/")) return HOME;
  try {
    const url = new URL(path, self.location.origin);
    return isAppPage(url) ? url.pathname + url.search : HOME;
  } catch {
    return HOME;
  }
}

function readMessage(data) {
  try {
    return (data && data.json()) || {};
  } catch {
    return {};
  }
}

// Every push has to show something, or the browser takes the permission back
self.addEventListener("push", (event) => {
  const message = readMessage(event.data);
  const options = {
    body: message.body || "Something new is waiting for you",
    icon: "/static/logo256.png",
    data: { url: appPath(message.url) },
  };
  if (message.tag) Object.assign(options, { tag: message.tag, renotify: true });
  event.waitUntil(self.registration.showNotification(message.title || "FitApp", options));
});

async function openApp(path) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const pages = windows.filter((page) => isAppPage(new URL(page.url)));
  const page = pages.find((p) => p.visibilityState === "visible") || pages[0];
  if (page) {
    try {
      const focused = (await page.focus()) || page;
      focused.postMessage({ type: "open", url: path }); // the app goes there itself, so nothing unsaved is lost
      return;
    } catch {
      // the window can't be used any more: open a new one
    }
  }
  await self.clients.openWindow(path);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openApp(appPath(event.notification.data && event.notification.data.url)));
});

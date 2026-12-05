// Home list scroll position, remembered when leaving Home for a workout's detail page
// and restored (once) when Home mounts again, whether via the back button or browser back.

const KEY = 'homeScrollY';
const MAX_AGE_MS = 30 * 60 * 1000; // an old, never-consumed position is ignored

export function rememberHomeScroll(y = window.scrollY, now = Date.now()) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ y: Math.max(0, Math.round(y)), at: now }));
  } catch {}
}

/** The remembered position (cleared on read), or null if none / too old. */
export function takeHomeScroll(now = Date.now()) {
  try {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    const { y, at } = JSON.parse(raw) || {};
    if (!Number.isFinite(y) || !Number.isFinite(at) || now - at > MAX_AGE_MS) return null;
    return y;
  } catch {
    return null;
  }
}

export function forgetHomeScroll() {
  try { sessionStorage.removeItem(KEY); } catch {}
}

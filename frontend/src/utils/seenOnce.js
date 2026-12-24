// Remembered per user on this device: "Not now" answers and first-time hints that show once.
const key = (name, username) => `${name}:${username || ''}`;

export function wasSeen(name, username) {
  try { return localStorage.getItem(key(name, username)) === '1'; } catch { return false; }
}

export function rememberSeen(name, username) {
  try { localStorage.setItem(key(name, username), '1'); } catch { /* storage unavailable */ }
}

export const FIRST_SET_LOGGED = 'firstSetLogged';
export const FIRST_SUMMARY_HINT = 'firstSummaryHint';

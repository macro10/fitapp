// An opened Invite Link's token is kept in sessionStorage until it's redeemed, so it survives
// login / register (and a session-expiry bounce to /auth).
// Stored as { token, at }; dropped after an hour, on logout and when the user gives up on it.
const KEY = "pendingInviteToken";
const TTL_MS = 60 * 60 * 1000;

export const inviteUrl = (token) => `${window.location.origin}/invite/${token}`;

export function keepPendingInvite(token) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() })); } catch { /* storage unavailable */ }
}

export function pendingInvite() {
  try {
    const { token, at } = JSON.parse(sessionStorage.getItem(KEY)) || {};
    if (typeof token === "string" && token && Date.now() - at < TTL_MS) return token;
  } catch { /* unavailable or malformed */ }
  clearPendingInvite();
  return null;
}

export function clearPendingInvite() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

/** Where to go after login / register: the pending invite if any, else Home. */
export const postAuthPath = () => {
  const token = pendingInvite();
  return token ? `/invite/${encodeURIComponent(token)}` : "/";
};

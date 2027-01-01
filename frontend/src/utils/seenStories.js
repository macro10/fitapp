// Which stories were seen, per user on this device: { friend id: the latest_id seen }.
const key = (username) => `storiesSeen:${username || ''}`;

export function readSeenStories(username) {
  try {
    const seen = JSON.parse(localStorage.getItem(key(username)));
    return seen && typeof seen === 'object' ? { ...seen } : {};
  } catch { return {}; }
}

export function writeSeenStories(username, seen) {
  try { localStorage.setItem(key(username), JSON.stringify(seen)); } catch { /* storage unavailable */ }
}

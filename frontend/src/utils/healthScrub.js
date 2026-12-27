// The browser's copy of backend/health/scrub.py `scrub`: an error text is cleaned before it leaves the device
// (the server cleans again before it stores). No lookbehind: older Safari cannot parse it; where the server
// looks behind, the character before is captured and put back.
// Every pattern takes time in step with the length of the text (healthScrub.test.js measures it): one that can
// only begin at the start of a run of characters, or that takes the whole run and lets a function decide.
export const REDACTED = "[redacted]";

// Letters as the server's \w knows them: ASCII plus the letters beyond it (accents, Greek, Cyrillic, CJK ...),
// without the signs and punctuation blocks (curly quotes live there). No `u` flag or \p{} needed.
const L = "\\w\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u1fff\\u2c00-\\u2fff\\u3040-\\ud7ff\\uf900-\\ufdff";
const W = `${L}-`;

const URL_TAIL = /(\S)[?#][^\s'")]+/g; // query string or fragment
const ORIGIN = /[a-z][a-z0-9+.-]*(:\/\/[^/\s'")]*)?/gi; // "https://host:port" of a URL: only its path stays
const BEARER = /\bbearer\s+[^\s'",]+/gi;
const JWT = new RegExp(`eyJ[${W}]+(?:\\.[${W}]+){0,2}|(^|[^${W}])[${W}]{8,}\\.[${W}]{8,}\\.[${W}]{8,}`, "g");
const EMAIL = new RegExp(`[${L}.+-]+(@[${W}]+(?:\\.[${W}]+)*)?`, "g");
const INVITE = /(\/invite(?:-link)?\/+)(?!reset\b|:token\b)[^/\s?#'")]+/gi;
// Quoted text is what a user typed or a server answered. A straight or curly single quote between two letters
// is an apostrophe (can't), not a quote. A quote that does not close takes the rest of its line with it, in the
// same pass: no place is looked at twice. (\x60 is the backtick.)
const NO_LETTER = `(?![${L}])`;
const BEFORE = `(^|[^${L}'\\u2019])`;
const REST = "[^\\n]*";
const SINGLE = `'[^\\n]*?'${NO_LETTER}`;
const PAIR = `"[^"\\n]*"|\\u201c[^\\u201d\\n]*\\u201d|\\x60[^\\x60\\n]*\\x60|\\u2018[^\\n]*?\\u2019${NO_LETTER}`;
const MORE = `(?:${SINGLE}|${PAIR})*(?:["'\\x60\\u2018\\u2019\\u201c\\u201d]${REST})?`; // quotes right behind
const QUOTES = new RegExp([
  `(?:${PAIR})${MORE}`,
  `["\\x60\\u2018\\u201c\\u201d]${REST}`,
  `${BEFORE}${SINGLE}${MORE}`,
  `${BEFORE}['\\u2019]${REST}`,
  `['\\u2019]${NO_LETTER}${REST}`,
].join("|"), "g");
const TOKEN = new RegExp(`(^|[^${W}])(?=[${W}]*[A-Za-z])(?=[${W}]*\\d)[${W}]{16,}`, "g");

const LAST_RUN = /^([\s\S]*\s)?\S+$/; // anchored in front: looks for the last whitespace once, from the end

/**
 * The first `room` characters, for `scrub`. A text that really is cut also loses its last unbroken run: half an
 * email or token is one no pattern knows. (A quote cut open takes the rest of its line in `scrub`.)
 */
export function cut(text, room) {
  return text.length > room ? text.slice(0, room).replace(LAST_RUN, `$1${REDACTED}`) : text;
}

const kept = (value) => (typeof value === "string" ? value : "");
const keepBefore = (match, before, alsoBefore) => kept(before) + kept(alsoBefore) + REDACTED;

/**
 * Drops query strings, fragments and the origin of URLs; replaces tokens, JWT-like strings, emails, invite
 * tokens, quoted text (an unclosed quote: the rest of its line) and long runs of letters mixed with digits.
 * Callers `cut` the text to a sane length first.
 */
export function scrub(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(URL_TAIL, "$1")
    .replace(ORIGIN, (match, origin) => (origin === undefined ? match : ""))
    .replace(BEARER, REDACTED)
    .replace(JWT, keepBefore)
    .replace(EMAIL, (match, domain) => (domain === undefined ? match : REDACTED))
    .replace(INVITE, `$1${REDACTED}`)
    .replace(QUOTES, keepBefore)
    .replace(TOKEN, keepBefore);
}

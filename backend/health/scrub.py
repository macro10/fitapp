"""Scrubbing and grouping of error texts before anything is stored."""
import hashlib
import re

REDACTED = '[redacted]'
MESSAGE_MAX, STACK_MAX = 300, 4000

_URL_TAIL = re.compile(r'(?<=\S)[?#][^\s\'")]+')  # query string or fragment
_BEARER = re.compile(r'(?i)\bbearer\s+[^\s\'",]+')
_JWT = re.compile(r'eyJ[\w-]+(?:\.[\w-]+){0,2}|\b[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}\b')
_EMAIL = re.compile(r'[\w.+-]+@(?!https?:)[\w-]+(?:\.[\w-]+)*')  # not a Firefox frame "fn@http://"
_INVITE = re.compile(r'(?i)(/invite(?:-link)?/+)(?!reset\b|:token\b)[^/\s?#\'")]+')
# Quoted text is what a user typed or a server answered. A straight or curly single quote
# between two letters is an apostrophe (can't), not a quote.
_QUOTED = re.compile(
    r'"[^"\n]*"|\u201c[^\u201d\n]*\u201d|`[^`\n]*`'
    r'|(?<!\w)\'[^\n]*?\'(?!\w)|\u2018[^\n]*?\u2019(?!\w)')
_OPEN_QUOTE = re.compile(r'(?:["\u201c\u201d\u2018`]|(?<!\w)[\'\u2019]|[\'\u2019](?!\w))[^\n]*')
_TOKEN = re.compile(r'(?<![\w-])(?=[\w-]*[A-Za-z])(?=[\w-]*\d)[\w-]{16,}')
_FRAME = re.compile(r'^\s*at |@')


def scrub(text):
    """What a browser reported, made safe to store.

    Drops query strings and fragments; replaces tokens, JWT-like strings, emails, invite
    tokens, quoted text (an unclosed quote: the rest of its line) and long runs of letters
    mixed with digits (16+ of A-Z a-z 0-9 _ -).
    """
    text = _URL_TAIL.sub('', text)
    text = _BEARER.sub(REDACTED, text)
    text = _JWT.sub(REDACTED, text)
    text = _EMAIL.sub(REDACTED, text)
    text = _INVITE.sub(r'\1' + REDACTED, text)
    text = _OPEN_QUOTE.sub(REDACTED, _QUOTED.sub(REDACTED, text))
    return _TOKEN.sub(REDACTED, text)


def normalize(text):
    """The same error with other ids, line numbers or bundle hashes gets the same text."""
    text = re.sub(r'\b[0-9a-f]{8,}\b', 'H', text.lower())
    return re.sub(r'\s+', ' ', re.sub(r'\d+', 'N', text)).strip()[:200]


def top_frame(stack):
    """The frame nearest the error: the first one of a browser stack."""
    frames = [line for line in stack.splitlines() if _FRAME.search(line)]
    return normalize(frames[0]) if frames else ''


def fingerprint(source, message, frame):
    return hashlib.sha256(f'{source}|{normalize(message)}|{frame}'.encode()).hexdigest()[:40]


def user_agent_family(raw):
    """A short family like "iOS Safari"; the raw User-Agent is never stored."""
    if not raw or not isinstance(raw, str):
        return ''
    systems = (('iPhone', 'iOS'), ('iPad', 'iOS'), ('Android', 'Android'), ('Windows', 'Windows'),
               ('Mac OS X', 'macOS'), ('Linux', 'Linux'))
    browsers = (('Edg', 'Edge'), ('CriOS', 'Chrome'), ('FxiOS', 'Firefox'), ('Firefox', 'Firefox'),
                ('Chrome', 'Chrome'), ('Safari', 'Safari'))
    system = next((name for mark, name in systems if mark in raw), '')
    browser = next((name for mark, name in browsers if mark in raw), '')
    return f'{system} {browser}'.strip() or 'Other'

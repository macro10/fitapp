"""Scrubbing and grouping of error texts before anything is stored."""
import hashlib
import re

REDACTED = '[redacted]'
MESSAGE_MAX, STACK_MAX = 300, 4000

_URL_TAIL = re.compile(r'(?<=\S)[?#][^\s\'")]+')  # query string or fragment
_BEARER = re.compile(r'(?i)\bbearer\s+[^\s\'",]+')
# Every pattern takes time in step with the length of the text (a test measures it): the JWT one begins only
# at the start of a run; the email one takes the whole run and the function keeps it when no "@host" follows.
_JWT = re.compile(r'eyJ[\w-]+(?:\.[\w-]+){0,2}|(?<![\w-])[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}\b')
_EMAIL = re.compile(r'[\w.+-]+(@(?!https?:)[\w-]+(?:\.[\w-]+)*)?')  # not a Firefox frame "fn@http://"
_INVITE = re.compile(r'(?i)(/invite(?:-link)?/+)(?!reset\b|:token\b)[^/\s?#\'")]+')
# Quoted text is what a user typed or a server answered. A straight or curly single quote
# between two letters is an apostrophe (can't), not a quote. A quote that does not close takes the
# rest of its line with it, in the same pass: no place is looked at twice.
_QUOTES = re.compile(
    r'"[^"\n]*"|\u201c[^\u201d\n]*\u201d|`[^`\n]*`'
    r'|(?<!\w)\'[^\n]*?\'(?!\w)|\u2018[^\n]*?\u2019(?!\w)'
    r'|(?:["\u201c\u201d\u2018`]|(?<!\w)[\'\u2019]|[\'\u2019](?!\w))[^\n]*')
_TOKEN = re.compile(r'(?<![\w-])(?=[\w-]*[A-Za-z])(?=[\w-]*\d)[\w-]{16,}')
_LAST_RUN = re.compile(r'(?s)\A(.*\s)?\S+\Z')  # anchored in front: looks for the last whitespace once, from the end
_FRAME = re.compile(r'^\s*at |@')


def cut(text, room):
    """The first `room` characters, for `scrub`.

    A text that really is cut also loses its last unbroken run: half an email or token is one
    no pattern knows. (A quote cut open takes the rest of its line in `scrub`.)
    """
    return _LAST_RUN.sub(r'\1' + REDACTED, text[:room]) if len(text) > room else text


def scrub(text):
    """What a browser reported, made safe to store.

    Drops query strings and fragments; replaces tokens, JWT-like strings, emails, invite
    tokens, quoted text (an unclosed quote: the rest of its line) and long runs of letters
    mixed with digits (16+ of A-Z a-z 0-9 _ -). Callers `cut` the text to a sane length first.
    """
    text = _URL_TAIL.sub('', text)
    text = _BEARER.sub(REDACTED, text)
    text = _JWT.sub(REDACTED, text)
    text = _EMAIL.sub(lambda found: REDACTED if found.group(1) else found.group(0), text)
    text = _INVITE.sub(r'\1' + REDACTED, text)
    text = _QUOTES.sub(REDACTED, text)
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

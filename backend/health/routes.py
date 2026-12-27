"""Route patterns. Health signals store patterns only, never a URL with ids or tokens in it."""
import re

# The frontend's screens (frontend/src/App.jsx). Shared by the screens ingest and the admin
# summary ("not opened" = a pattern here without views). A test keeps it in step with App.jsx.
FRONTEND_ROUTES = (
    '/', '/analytics', '/analytics/volume', '/friends', '/friends/manage', '/friends/crew',
    '/friends/people/:id', '/friends/workouts/:id', '/auth', '/invite/:token',
    '/log', '/log/:draftId', '/log/:draftId/add', '/log/:draftId/exercise/:itemKey',
    '/body-weight', '/workouts/:id', '/workouts/:id/summary', '/exercises/:id', '/areas/:group',
    '/goals/new', '/goals/reached', '/goals/:id', '/recap', '/recap/:monday',
    '/workout/exercise-selector', '/dev/components',
)
OTHER = 'other'
UNMATCHED = 'unmatched'

_KNOWN = frozenset(FRONTEND_ROUTES)
_MATCHERS = [
    (pattern, re.compile(re.sub(r':\w+', '[^/]+', pattern)))
    for pattern in sorted((p for p in FRONTEND_ROUTES if ':' in p), key=lambda p: p.count(':'))
]


def frontend_route(value):
    """A known frontend route pattern for a pattern or a raw path; anything else is "other"."""
    if not isinstance(value, str):
        return OTHER
    path = value[:300].split('?')[0].split('#')[0].strip()
    if len(path) > 1:
        path = path.rstrip('/')
    if path in _KNOWN:
        return path
    for pattern, regex in _MATCHERS:
        if regex.fullmatch(path):
            return pattern
    return OTHER


def backend_route(request):
    """The URL name ("workout-detail") or pattern ("api/workouts/<pk>/glance/") of a request."""
    match = getattr(request, 'resolver_match', None)
    if match is None:
        return UNMATCHED
    return ((match.view_name if match.url_name else match.route) or UNMATCHED)[:120]

import json
import re
import time
from datetime import date, datetime, timedelta, timezone as dt_timezone
from pathlib import Path
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.test import RequestFactory, TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import include, path
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.views import APIView

from . import services
from .middleware import record_view_exception
from .models import ErrorGroup, RouteDay, ScreenDay
from .routes import FRONTEND_ROUTES, frontend_route
from .scrub import scrub, user_agent_family
from .views import DEFAULT_LIMITS

JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.c2lnbmF0dXJlc2lnbmF0dXJl'
ERRORS, SCREENS = '/api/health/errors/', '/api/health/screens/'


def ok(request, **kwargs):
    return JsonResponse({'ok': True})


def boom(request, pk):
    raise ValueError("bad value 'bob@example.com' for 12345 by zed-the-user")


class BoomView(APIView):
    def get(self, request, pk):
        raise RuntimeError("no row for 'bob@example.com' id 12345 of zed-the-user")


def deep_one():
    return json.loads('{')


def deep_two():
    return json.loads('{')


def deep(request, pk):
    """Two bugs that both end in the same library frame."""
    return JsonResponse((deep_one if pk == 1 else deep_two)())


SERVER_ERROR = {'error': {'code': 'server_error', 'message': 'An unexpected error occurred.', 'status': 500}}
EXCEPTION_TEXT = ('bob', 'example.com', '12345', 'zed-the-user', 'bad value', 'no row')


urlpatterns = [
    path('api/ok/<int:pk>/', ok),
    path('api/named/<str:token>/', ok, name='named-thing'),
    path('api/boom/<int:pk>/', boom, name='boom-detail'),
    path('api/drf-boom/<int:pk>/', BoomView.as_view(), name='drf-boom'),
    path('api/boom-too/<int:pk>/', boom, name='boom-too'),
    path('api/deep/<int:pk>/', deep, name='deep'),
    path('', include('backend.urls')),
]


def stored_text():
    """Everything the health tables hold, as one string."""
    rows = [*ErrorGroup.objects.values(), *ScreenDay.objects.values(), *RouteDay.objects.values()]
    return json.dumps(rows, default=str)


@override_settings(HEALTH_SIGNALS=True, ROOT_URLCONF='health.tests', RELEASE='abc1234')
class HealthTestCase(TestCase):
    def setUp(self):
        cache.clear()
        self.user = get_user_model().objects.create_user('ann', password='pw-for-tests-1')
        self.client = APIClient()
        self.client.raise_request_exception = False
        self.anonymous = APIClient()
        self.client.force_authenticate(self.user)

    def report(self, client=None, **fields):
        body = {'message': 'Cannot read x', 'route': '/workouts/:id', 'kind': 'error', **fields}
        return (client or self.client).post(ERRORS, body, format='json')


class ErrorIngestTests(HealthTestCase):
    def test_identical_errors_are_grouped(self):
        stack = 'TypeError: x\n    at render (https://app/static/js/main.1a2b3c4d.js:2:345)'
        self.assertEqual(self.report(message='Workout 12 failed', stack=stack, status=503).status_code, 204)
        first = ErrorGroup.objects.get()
        self.report(message='Workout 13 failed', stack=stack.replace('345', '999'))
        group = ErrorGroup.objects.get()
        self.assertEqual((group.count, group.source, group.kind), (2, 'frontend', 'error'))
        self.assertEqual((group.route, group.release, group.last_user), ('/workouts/:id', 'abc1234', self.user))
        self.assertEqual(first.last_status, 503)
        self.assertIsNone(group.last_status)
        self.assertEqual(group.first_seen, first.first_seen)
        self.assertGreater(group.last_seen, first.last_seen)
        self.report(message='Something else')
        self.assertEqual(ErrorGroup.objects.count(), 2)

    def test_scrubs_and_truncates(self):
        message = f'Failed {JWT} for bob@example.com at /invite/Sup3rSecretTok ' + 'm' * 400
        self.report(message=message, stack=f'at f (/api/invite-link/Sup3rSecretTok/redeem/)\n{JWT}\n' + 's' * 5000,
                    route='/invite/Sup3rSecretTok?x=1')
        group = ErrorGroup.objects.get()
        self.assertEqual(len(group.message), 300)
        self.assertEqual(len(group.stack), 4000)
        self.assertEqual(group.route, '/invite/:token')
        self.assertIn('/invite/[redacted]', group.message)
        for secret in ('eyJ', 'bob@example.com', 'Sup3rSecretTok'):
            self.assertNotIn(secret, stored_text())

    def test_huge_adversarial_reports_cost_no_time(self):
        hard = [piece * (1_000_000 // len(piece)) for piece in ('a-', '"', "'a ", '\u201c', '\u2018', 'a.', 'a@', " '")]
        for text in hard:  # cut before any pattern runs
            started = time.perf_counter()
            services.record_frontend_error({'message': text, 'stack': text, 'kind': 'error', 'route': '/'}, None, '')
            self.assertLess(time.perf_counter() - started, 2, text[:6])
        self.assertTrue(ErrorGroup.objects.exists())
        for group in ErrorGroup.objects.all():
            self.assertLessEqual((len(group.message), len(group.stack)), (300, 4000))
        ErrorGroup.objects.all().delete()
        with mock.patch('health.services.record_frontend_error') as record:  # a body over the limit: never parsed
            started = time.perf_counter()
            self.assertEqual(self.report(message=hard[0], stack=hard[0]).status_code, 204)
            self.assertLess(time.perf_counter() - started, 2)
        record.assert_not_called()
        for piece in ('a-', "'a ", 'a.'):  # the biggest body that is accepted
            cache.clear()
            started = time.perf_counter()
            self.report(message=piece * (7000 // len(piece)), stack=piece * (7000 // len(piece)))
            self.assertLess(time.perf_counter() - started, 2, piece)
        self.assertTrue(ErrorGroup.objects.exists())
        for text in hard:  # the patterns themselves: a quadratic one takes 5 s or more at this length
            started = time.perf_counter()
            scrub(text[:50_000])
            self.assertLess(time.perf_counter() - started, 2, text[:6])

    def recorded(self, field, text):
        """What would be stored of a message or stack, without writing it."""
        data = {'message': 'boom', 'kind': 'error', 'route': '/', field: text}
        with mock.patch('health.services._record_error') as record:
            services.record_frontend_error(data, None, '')
        return record.call_args.args[2 if field == 'message' else 3][:300 if field == 'message' else 4000]

    @staticmethod
    def front(length):
        """Quoted filler: it shrinks to [redacted], so the place of the cut lands inside the final text."""
        return f'No "{"w" * (length - 10)}" for '

    def test_no_part_of_a_secret_on_the_cut_stays(self):
        phrase = 'Squat day with Jane'
        secrets = (  # the text with the secret, the part that must not stay
            *((text, text) for text in ('jane.doe@example.com', 'зоя.bób@почта.рф', JWT, 'a1b2c3d4e5f6g7h8i9')),
            ('/invite/Sup3rSecretTok', 'Sup3rSecretTok'),
            (f'"{phrase}"', phrase), (f"'{phrase}'", phrase), (f'\u201c{phrase}\u201d', phrase),
        )
        for field, room in (('message', services.MESSAGE_CUT), ('stack', services.STACK_CUT)):
            for text, secret in secrets:
                pieces = [secret[i:i + 4] for i in range(len(secret) - 3)]
                for at in range(len(text) + 2):
                    result = self.recorded(field, f'{self.front(room - at)}{text} and then some more words')
                    self.assertTrue(result.startswith('No [redacted] for'), result)
                    self.assertEqual([p for p in pieces if p in result], [], (field, at, result))

    def test_only_a_text_that_was_cut_loses_its_last_word(self):
        for field, room in (('message', services.MESSAGE_CUT), ('stack', services.STACK_CUT)):
            fits = f'{self.front(room - 9)}last word'
            self.assertEqual(len(fits), room)
            self.assertEqual(self.recorded(field, fits), 'No [redacted] for last word')
            self.assertEqual(self.recorded(field, f'{fits}s'), 'No [redacted] for last [redacted]')
            self.assertEqual(self.recorded(field, 'w' * (room + 1)), '[redacted]')

    def test_emails_with_other_letters_are_redacted_whole(self):
        for text in ('mail b\u00f3b@example.com bounced', 'mail \u0437\u043e\u044f@\u043f\u043e\u0447\u0442\u0430.\u0440\u0444 bounced'):
            self.assertEqual(scrub(text), 'mail [redacted] bounced')
        self.assertNotIn('carl', scrub('one a@b.+carl@d two'))
        self.assertEqual(scrub('"\'ann\' secret'), '[redacted]')

    def test_user_agent_is_a_family(self):
        ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Version/17.0 Mobile/15E148 Safari/604.1'
        self.client.post(ERRORS, {'message': 'm', 'kind': 'error', 'route': '/'}, format='json', HTTP_USER_AGENT=ua)
        self.assertEqual(ErrorGroup.objects.get().last_user_agent, 'iOS Safari')
        self.assertEqual(user_agent_family('Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537 Edg/120'), 'Windows Edge')
        self.assertEqual(user_agent_family('curl/8'), 'Other')

    def test_bad_input_is_dropped_with_204(self):
        bodies = ['not json', '[1, 2]', '{}', '{"message": 5, "kind": "error"}', '{"message": "m", "kind": "nope"}',
                  '{"message": "  ", "kind": "error"}', json.dumps({'message': 'm' * 20000, 'kind': 'error'})]
        for body in bodies:
            response = self.client.post(ERRORS, body, content_type='application/json')
            self.assertEqual(response.status_code, 204, body[:40])
        self.assertEqual(self.report(status='abc', stack=7, route=9).status_code, 204)
        group = ErrorGroup.objects.get()
        self.assertEqual((group.last_status, group.stack, group.route), (None, '', 'other'))

    def test_anonymous_accepted_and_broken_token_is_anonymous(self):
        self.assertEqual(self.report(self.anonymous, route='/auth').status_code, 204)
        broken = APIClient()
        broken.credentials(HTTP_AUTHORIZATION='Bearer nonsense')
        self.assertEqual(self.report(broken, message='Other one').status_code, 204)
        self.assertEqual(ErrorGroup.objects.filter(last_user=None).count(), 2)

    @override_settings(HEALTH_SIGNALS_LIMITS={'errors_anon': 3, 'errors_user': 2})
    def test_floods(self):
        codes = [self.report(self.anonymous, message=f'anon {chr(97 + i)}').status_code for i in range(5)]
        self.assertEqual(codes, [204, 204, 204, 429, 429])
        codes = [self.report(message=f'user {chr(97 + i)}').status_code for i in range(4)]
        self.assertEqual(codes, [204, 204, 204, 204])  # a signed-in flood is dropped quietly
        self.assertEqual(ErrorGroup.objects.count(), 5)
        self.assertNotIn('127.0.0.1', ' '.join(map(str, getattr(cache, '_cache', {}).keys())))

    def test_default_limits(self):
        self.assertEqual(DEFAULT_LIMITS['errors_anon'], 30)
        self.assertEqual(services.MAX_NEW_GROUPS_PER_DAY, 200)

    @override_settings(HEALTH_SIGNALS_LIMITS={'errors_anon': 3})
    def test_anonymous_limit_is_one_bucket_whatever_the_client_sends(self):
        codes = [
            APIClient().post(
                ERRORS, {'message': f'spoof {chr(97 + i)}', 'kind': 'error', 'route': '/auth'}, format='json',
                HTTP_X_FORWARDED_FOR=f'203.0.113.{i}, 10.1.1.{i}', HTTP_FLY_CLIENT_IP=f'198.51.100.{i}',
                HTTP_X_REAL_IP=f'192.0.2.{i}', REMOTE_ADDR=f'10.0.0.{i}', HTTP_USER_AGENT=f'agent-{i}',
            ).status_code for i in range(5)
        ]
        self.assertEqual(codes, [204, 204, 204, 429, 429])
        self.assertEqual(ErrorGroup.objects.count(), 3)
        self.assertEqual(self.report(message='signed in still counts').status_code, 204)
        self.assertEqual(ErrorGroup.objects.count(), 4)

    @override_settings(HEALTH_SIGNALS_MAX_NEW_GROUPS_PER_DAY=2)
    def test_new_groups_per_day_are_capped_and_known_ones_still_count(self):
        for name in ('alpha', 'beta', 'gamma'):
            self.assertEqual(self.report(message=name).status_code, 204)  # dropped without a word
        self.assertEqual(sorted(ErrorGroup.objects.values_list('message', flat=True)), ['alpha', 'beta'])
        self.report(message='alpha')
        self.assertEqual(ErrorGroup.objects.get(message='alpha').count, 2)
        ErrorGroup.objects.update(first_seen=timezone.now() - timedelta(days=2))
        self.report(message='gamma')
        self.assertEqual(ErrorGroup.objects.count(), 3)

    @override_settings(HEALTH_SIGNALS_MAX_NEW_GROUPS_PER_DAY=2)
    def test_a_frontend_flood_never_blocks_new_backend_groups(self):
        for name in ('alpha', 'beta', 'gamma'):
            self.report(message=name)
        self.assertEqual(ErrorGroup.objects.filter(source='frontend').count(), 2)  # frontend cap is full
        self.client.get('/api/boom/1/')
        self.assertEqual(ErrorGroup.objects.get(source='backend').message, 'ValueError in health.tests.boom')

    @override_settings(HEALTH_SIGNALS_MAX_NEW_GROUPS_PER_DAY=2)
    def test_backend_groups_have_their_own_cap(self):
        for url in ('/api/boom/1/', '/api/drf-boom/1/', '/api/deep/1/'):
            self.client.get(url)
        self.assertEqual(sorted(ErrorGroup.objects.values_list('route', flat=True)), ['boom-detail', 'drf-boom'])
        self.report(message='alpha')  # and a full backend cap leaves the frontend its own
        self.assertEqual(ErrorGroup.objects.filter(source='frontend').count(), 1)

    def test_leaks_found_in_review_are_redacted(self):
        leaks = {
            'redeem failed for token Xk9_aB3dQ7-pLm2ZtR8vWn4Yc6HsJf0e': 'Xk9_aB3d',
            'bad digest 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822c': '9f86d081',
            'at https://fit.example/auth#access_token=Sh0rtTok': 'Sh0rtTok',
            'see /page?name=Visible1&x now': 'Visible1',
            'GET /INVITE/TokUpper1 failed': 'TokUpper1',
            'GET /invite//TokDouble1 failed': 'TokDouble1',
            'mail john@localhost bounced': 'john',
            'Unexpected token \'B\', "Bench with Jo"... is not valid JSON': 'Bench',
            '\u201ctyped text\u201d value must be a decimal number.': 'typed',
            'name \u2018Mallory\u2019s own\u2019 is taken': 'Mallory',
            "can't find 'hidden-word' here": 'hidden-word',
            "Reverse for 'x' with arguments '('walter',)'": 'walter',
            'open `private note` failed': 'private',
            'unclosed "Squat day': 'Squat',
        }
        for text, secret in leaks.items():
            self.assertNotIn(secret, scrub(text), text)
        self.report(message=' | '.join(leaks)[:1500], stack='\n'.join(leaks))
        group = ErrorGroup.objects.get()
        for secret in leaks.values():
            self.assertNotIn(secret, group.stack)
            self.assertNotIn(secret, group.message)

    def test_scrub_keeps_what_helps(self):
        for text in ("Cannot read properties of undefined", "can't load chunk 12", 'Request failed with status code 500',
                     'render@https://fit.example/static/js/main.3f2a1b9c.js:2:1234',
                     '    at WorkoutCard (https://fit.example/static/js/main.3f2a1b9c.js:2:1234)'):
            self.assertEqual(scrub(text), text)

    def test_write_failure_is_swallowed(self):
        with mock.patch('health.services._write_error', side_effect=DatabaseError('down')):
            self.assertEqual(self.report().status_code, 204)
        with mock.patch('health.services.record_frontend_error', side_effect=RuntimeError('bug')):
            self.assertEqual(self.report().status_code, 204)

    def test_only_listed_fields_are_stored(self):
        self.client.post(ERRORS + '?token=QueryS3cret', {
            'message': 'm', 'kind': 'network', 'route': '/log/abc-draft/exercise/item9?w=BodyS3cret',
            'body': 'BodyS3cret', 'weight': 'BodyS3cret'}, format='json', HTTP_X_SECRET='HeaderS3cret')
        self.assertEqual(ErrorGroup.objects.get().route, '/log/:draftId/exercise/:itemKey')
        for secret in ('QueryS3cret', 'BodyS3cret', 'HeaderS3cret', 'abc-draft', '127.0.0.1'):
            self.assertNotIn(secret, stored_text())


class ScreenIngestTests(HealthTestCase):
    def post(self, views, client=None):
        return (client or self.client).post(SCREENS, {'views': views}, format='json')

    def test_needs_login(self):
        self.assertEqual(self.post([{'route': '/', 'count': 1}], self.anonymous).status_code, 401)
        self.assertEqual(ScreenDay.objects.count(), 0)

    def test_upserts_per_new_york_day_user_and_route(self):
        day = date(2026, 3, 1)
        with mock.patch('health.services.new_york_today', return_value=day):
            self.post([{'route': '/', 'count': 2}, {'route': '/workouts/77', 'count': 1}, {'route': '/', 'count': 1}])
            self.post([{'route': '/', 'count': 4}, {'route': '/secret/place', 'count': 2}])
        rows = {row.route: row.views for row in ScreenDay.objects.filter(date=day, user=self.user)}
        self.assertEqual(rows, {'/': 7, '/workouts/:id': 1, 'other': 2})
        other = get_user_model().objects.create_user('ben', password='pw-for-tests-1')
        client = APIClient()
        client.force_authenticate(other)
        with mock.patch('health.services.new_york_today', return_value=day):
            self.post([{'route': '/', 'count': 1}], client)
        self.assertEqual(ScreenDay.objects.filter(route='/').count(), 2)

    def test_date_is_new_york_today(self):
        late_utc = datetime(2026, 3, 2, 3, 0, tzinfo=dt_timezone.utc)  # still Mar 1 in New York
        with mock.patch('django.utils.timezone.now', return_value=late_utc):
            self.post([{'route': '/', 'count': 1}])
        self.assertEqual(ScreenDay.objects.get().date, date(2026, 3, 1))

    def test_trims_to_50_items_and_drops_bad_ones(self):
        self.assertEqual(self.post([{'route': '/', 'count': 1}] * 60).status_code, 204)
        self.assertEqual(ScreenDay.objects.get().views, 50)
        bad = [5, {'route': '/', 'count': 'x'}, {'route': '/', 'count': 0}, {'route': '/', 'count': True},
               {'route': '/auth', 'count': 10 ** 9}]
        self.assertEqual(self.post(bad).status_code, 204)
        self.assertEqual(ScreenDay.objects.get(route='/auth').views, 1000)
        self.assertEqual(ScreenDay.objects.get(route='/').views, 50)
        for body in ('nope', '{"views": 3}', '[]'):
            self.assertEqual(self.client.post(SCREENS, body, content_type='application/json').status_code, 204)

    @override_settings(HEALTH_SIGNALS_LIMITS={'screens': 2})
    def test_flood_is_dropped(self):
        codes = [self.post([{'route': '/', 'count': 1}]).status_code for _ in range(4)]
        self.assertEqual(codes, [204] * 4)
        self.assertEqual(ScreenDay.objects.get().views, 2)

    def test_write_failure_is_swallowed(self):
        with mock.patch('health.services._write_screens', side_effect=DatabaseError('down')):
            self.assertEqual(self.post([{'route': '/', 'count': 1}]).status_code, 204)


class RoutePatternTests(TestCase):
    def test_frontend_route(self):
        cases = {'/': '/', '/goals/new': '/goals/new', '/goals/12': '/goals/:id', '/goals/:id': '/goals/:id',
                 '/log/d1/exercise/k2/': '/log/:draftId/exercise/:itemKey', '/analytics?tab=1': '/analytics',
                 '/nope': 'other', '': 'other', None: 'other', 12: 'other', '/workouts/1/2/3': 'other'}
        for value, expected in cases.items():
            self.assertEqual(frontend_route(value), expected, value)

    def test_every_screen_of_the_app_is_known(self):
        app = Path(__file__).resolve().parents[2] / 'frontend' / 'src' / 'App.jsx'
        if not app.exists():
            self.skipTest('frontend sources not here')
        paths = {'/' + p.lstrip('/') for p in re.findall(r'path="([^"*]+)"', app.read_text())}
        self.assertEqual(paths - set(FRONTEND_ROUTES), set())

    def test_scrub_keeps_patterns(self):
        self.assertEqual(scrub('GET /invite/:token and /api/invite-link/reset/'), 'GET /invite/:token and /api/invite-link/reset/')
        self.assertEqual(scrub('Authorization: Bearer abc.def'), 'Authorization: [redacted]')


class MiddlewareTests(HealthTestCase):
    def test_one_row_per_day_method_and_route_pattern(self):
        with mock.patch('health.middleware.monotonic', side_effect=[0, 0.02, 10, 10.6, 20, 20.1]):
            self.assertEqual(self.client.get('/api/ok/5/').status_code, 200)
            self.client.get('/api/ok/678/?q=QueryS3cret')
            self.client.post('/api/ok/5/', {'note': 'BodyS3cret'}, format='json')
        row = RouteDay.objects.get(method='GET')
        self.assertEqual((row.route, row.count, row.total_ms, row.max_ms, row.slow_count, row.error_count),
                         ('api/ok/<int:pk>/', 2, 620, 600, 1, 0))
        self.assertEqual(row.date, services.new_york_today())
        self.assertEqual(RouteDay.objects.get(method='POST').count, 1)
        self.client.get('/api/named/TokenS3cret/')
        self.client.get('/api/nothing/here/4242/')
        self.assertEqual(set(RouteDay.objects.values_list('route', flat=True)),
                         {'api/ok/<int:pk>/', 'named-thing', 'unmatched'})
        for secret in ('678', 'QueryS3cret', 'BodyS3cret', 'TokenS3cret', '4242'):
            self.assertNotIn(secret, stored_text())

    def test_skips_health_admin_and_pages(self):
        self.report()
        self.client.post(SCREENS, {'views': [{'route': '/', 'count': 1}]}, format='json')
        self.client.get('/admin/')
        self.client.get('/static/nothing.js')
        self.client.get('/sw.js')
        self.assertEqual(RouteDay.objects.count(), 0)

    def test_unhandled_exception_is_recorded_and_still_a_500(self):
        for pk in (7, 8):
            self.assertEqual(self.client.get(f'/api/boom/{pk}/').status_code, 500)
        group = ErrorGroup.objects.get()
        self.assertEqual((group.source, group.kind, group.route, group.last_status, group.count),
                         ('backend', 'exception', 'boom-detail', 500, 2))
        self.assertEqual(group.message, 'ValueError in health.tests.boom')
        self.assertRegex(group.stack.splitlines()[-1], r'^backend/health/tests\.py:\d+ boom$')
        for line in group.stack.splitlines():  # frames only: file:line function
            self.assertRegex(line, r'^[^\s:]+:\d+ \S+$')
        for text in EXCEPTION_TEXT:
            self.assertNotIn(text, group.message + group.stack)
        self.assertNotIn('bob@example.com', stored_text())
        row = RouteDay.objects.get()
        self.assertEqual((row.route, row.count, row.error_count), ('boom-detail', 2, 2))

    def test_exception_in_a_drf_view_is_recorded_once_and_the_answer_is_unchanged(self):
        for pk in (7, 8):
            response = self.client.get(f'/api/drf-boom/{pk}/')
            self.assertEqual((response.status_code, response.json()), (500, SERVER_ERROR))
        group = ErrorGroup.objects.get()
        self.assertEqual((group.source, group.kind, group.route, group.last_status, group.count, group.last_user),
                         ('backend', 'exception', 'drf-boom', 500, 2, self.user))
        self.assertRegex(group.message, r'^RuntimeError in health\.tests\.(BoomView\.)?get$')
        for text in EXCEPTION_TEXT:
            self.assertNotIn(text, group.message + group.stack)
        self.assertNotIn('bob@example.com', stored_text())
        row = RouteDay.objects.get()
        self.assertEqual((row.route, row.count, row.error_count), ('drf-boom', 2, 2))

    def test_same_library_exception_from_two_places_is_two_groups(self):
        for pk in (1, 2, 1):
            self.assertEqual(self.client.get(f'/api/deep/{pk}/').status_code, 500)
        groups = {group.message: group for group in ErrorGroup.objects.all()}
        self.assertEqual(sorted(groups), ['JSONDecodeError in health.tests.deep_one',
                                          'JSONDecodeError in health.tests.deep_two'])
        self.assertEqual(groups['JSONDecodeError in health.tests.deep_one'].count, 2)
        for group in groups.values():  # the stack still ends where it was raised, in the library
            self.assertEqual(group.route, 'deep')
            self.assertRegex(group.stack.splitlines()[-1], r'json/decoder\.py:\d+ raw_decode$')

    def test_same_exception_on_two_routes_is_two_groups(self):
        for url in ('/api/boom/1/', '/api/boom-too/1/', '/api/boom-too/2/'):
            self.client.get(url)
        self.assertEqual(sorted(ErrorGroup.objects.values_list('route', 'message', 'count')), [
            ('boom-detail', 'ValueError in health.tests.boom', 1),
            ('boom-too', 'ValueError in health.tests.boom', 2),
        ])

    def test_exception_without_a_project_frame_names_the_raising_frame(self):
        try:
            json.loads('{')
        except ValueError as caught:
            exc = caught.with_traceback(caught.__traceback__.tb_next)  # library frames only
        services.record_backend_error(exc, 'deep', None, '')
        self.assertRegex(ErrorGroup.objects.get().message,
                         r'^JSONDecodeError in json\.decoder\.(JSONDecoder\.)?raw_decode$')

    def test_one_exception_is_counted_once(self):
        request = RequestFactory().get('/api/drf-boom/1/')
        try:
            raise KeyError('zed-the-user')
        except KeyError as exc:
            record_view_exception(request, exc)
            record_view_exception(request, exc)
        group = ErrorGroup.objects.get()
        self.assertEqual((group.count, group.last_user), (1, None))
        self.assertNotIn('zed-the-user', group.message + group.stack)

    def test_drf_handler_never_changes_the_response(self):
        with mock.patch('health.middleware.record_view_exception', side_effect=RuntimeError('bug')):
            response = self.client.get('/api/drf-boom/1/')
        self.assertEqual((response.status_code, response.json()), (500, SERVER_ERROR))
        with mock.patch('health.services._write_error', side_effect=DatabaseError('down')):
            response = self.client.get('/api/drf-boom/1/')
        self.assertEqual((response.status_code, response.json()), (500, SERVER_ERROR))
        self.assertEqual(ErrorGroup.objects.count(), 0)

    def test_write_failure_never_changes_the_response(self):
        with mock.patch('health.services._write_route_day', side_effect=DatabaseError('down')), \
                mock.patch('health.services._write_error', side_effect=DatabaseError('down')):
            self.assertEqual(self.client.get('/api/ok/1/').json(), {'ok': True})
            self.assertEqual(self.client.get('/api/boom/1/').status_code, 500)
        with mock.patch('health.services.record_request', side_effect=RuntimeError('bug')), \
                mock.patch('health.services.record_backend_error', side_effect=RuntimeError('bug')):
            self.assertEqual(self.client.get('/api/ok/1/').status_code, 200)
            self.assertEqual(self.client.get('/api/boom/1/').status_code, 500)
        self.assertEqual(RouteDay.objects.count() + ErrorGroup.objects.count(), 0)

    def test_exactly_one_extra_query_per_request(self):
        self.anonymous.get('/api/ok/1/')  # the day's prune runs on the first write
        with CaptureQueriesContext(connection) as queries:
            self.anonymous.get('/api/ok/1/')
        # the test's own transaction makes _safely add a savepoint; outside one there is none
        real = [q['sql'] for q in queries if 'SAVEPOINT' not in q['sql']]
        self.assertEqual(len(real), 1, real)
        self.assertIn('ON CONFLICT', real[0])

    @override_settings(HEALTH_SIGNALS=False)
    def test_off_means_no_queries_and_nothing_stored(self):
        with self.assertNumQueries(0):
            self.anonymous.get('/api/ok/1/')
            self.assertEqual(self.report(self.anonymous).status_code, 204)
        self.client.get('/api/boom/1/')
        with self.assertNumQueries(0):
            self.assertEqual(self.client.get('/api/drf-boom/1/').json(), SERVER_ERROR)
        self.client.post(SCREENS, {'views': [{'route': '/', 'count': 1}]}, format='json')
        self.assertEqual(RouteDay.objects.count() + ErrorGroup.objects.count() + ScreenDay.objects.count(), 0)


class DefaultsTests(TestCase):
    def test_off_by_default_under_manage_py_test(self):
        from django.conf import settings
        self.assertFalse(settings.HEALTH_SIGNALS)
        self.assertEqual(settings.MIDDLEWARE[-1], 'health.middleware.HealthSignalsMiddleware')


class PruneTests(HealthTestCase):
    def old_rows(self):
        old = services.new_york_today() - timedelta(days=91)
        then = timezone.now() - timedelta(days=91)
        ErrorGroup.objects.create(fingerprint=f'old{ErrorGroup.objects.count()}', source='backend', message='old',
                                  first_seen=then, last_seen=then)
        ScreenDay.objects.get_or_create(date=old, user=self.user, route='/', defaults={'views': 1})
        RouteDay.objects.get_or_create(date=old, method='GET', route='r', defaults={'count': 1})

    def count(self):
        return ErrorGroup.objects.count() + ScreenDay.objects.count() + RouteDay.objects.count()

    def test_prunes_rows_older_than_90_days_at_most_once_a_day(self):
        self.old_rows()
        recent = services.new_york_today() - timedelta(days=89)
        RouteDay.objects.create(date=recent, method='GET', route='r', count=1)
        self.client.get('/api/ok/1/')
        self.assertEqual(self.count(), 2)  # the recent row and today's
        self.old_rows()
        self.client.get('/api/ok/1/')
        self.report()
        self.assertEqual(self.count(), 6)  # not pruned again today

    def test_prune_failure_is_swallowed(self):
        with mock.patch('health.services._prune', side_effect=DatabaseError('down')):
            self.assertEqual(self.client.get('/api/ok/1/').status_code, 200)

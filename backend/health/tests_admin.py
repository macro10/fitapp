"""Admin for health signals: read-only lists and the Health summary page (ticket 03)."""
from datetime import date, datetime, timedelta, timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from workouts.services.records_service import new_york_today

from . import summary
from .models import ErrorGroup, RouteDay, ScreenDay
from .routes import FRONTEND_ROUTES

SUMMARY = '/admin/health/summary/'
User = get_user_model()


def error_group(n=0, **fields):
    now = timezone.now()
    values = {
        'fingerprint': f'f{n}', 'source': 'frontend', 'kind': 'error', 'message': f'Problem {n}',
        'route': '/workouts/:id', 'release': 'abc1234', 'count': 1, 'first_seen': now - timedelta(days=30),
        'last_seen': now, **fields,
    }
    return ErrorGroup.objects.create(**values)


class NotableErrorsTests(SimpleTestCase):
    since = datetime(2026, 12, 20, tzinfo=dt_timezone.utc)

    def row(self, **fields):
        return {'message': 'Cannot read x', 'source': 'frontend', 'route': '/workouts/:id', 'count': 12,
                'first_seen': self.since - timedelta(days=9), **fields}

    def test_no_errors(self):
        self.assertEqual(summary.notable_errors([], self.since), 'No errors in the last 7 days.')

    def test_names_the_most_frequent_group(self):
        self.assertEqual(
            summary.notable_errors([self.row(), self.row(count=3)], self.since),
            'Most frequent: Cannot read x (frontend, /workouts/:id), 12 times in total.')

    def test_says_when_it_is_new_and_counts_once(self):
        row = self.row(count=1, route='', first_seen=self.since + timedelta(hours=1))
        self.assertEqual(
            summary.notable_errors([row], self.since),
            'Most frequent: Cannot read x (frontend), once in total, first seen in the last 7 days.')


class NotableScreensTests(SimpleTestCase):
    def test_no_views(self):
        self.assertEqual(summary.notable_screens([], 0, ['/recap']), 'No screen views in the last 30 days.')

    def test_names_the_most_used_screen_and_counts_unopened_ones(self):
        rows = [{'route': '/', 'views': 40, 'users': 3, 'share': 75}, {'route': '/recap', 'views': 2, 'users': 1, 'share': 25}]
        self.assertEqual(
            summary.notable_screens(rows, 4, ['/goals/new', '/areas/:group']),
            'Most used: /, opened by 3 of 4 active users (75%). 2 known screens were not opened.')

    def test_one_user_one_unopened_screen_and_none(self):
        rows = [{'route': '/', 'views': 1, 'users': 1, 'share': 100}]
        self.assertEqual(
            summary.notable_screens(rows, 1, ['/recap']),
            'Most used: /, opened by 1 of 1 active user (100%). 1 known screen was not opened.')
        self.assertEqual(
            summary.notable_screens(rows, 1, []), 'Most used: /, opened by 1 of 1 active user (100%).')


class NotableApiTests(SimpleTestCase):
    def row(self, **fields):
        return {'method': 'GET', 'route': 'workout-list', 'count': 10, 'avg_ms': 840, 'max_ms': 2000,
                'slow_pct': 50, 'errors': 0, **fields}

    def test_no_requests(self):
        self.assertEqual(summary.notable_api([]), 'No API requests in the last 7 days.')

    def test_names_the_slowest_route(self):
        rows = [self.row(), self.row(route='feed', avg_ms=120)]
        self.assertEqual(summary.notable_api(rows), 'Slowest: GET workout-list, 840 ms average.')

    def test_server_errors_come_first(self):
        rows = [self.row(), self.row(method='POST', route='feed', avg_ms=120, errors=3), self.row(route='x', errors=1)]
        self.assertEqual(summary.notable_api(rows), 'Server errors: POST feed answered with a 5xx 3 times.')
        self.assertEqual(
            summary.notable_api([self.row(errors=1)]), 'Server errors: GET workout-list answered with a 5xx once.')


class AdminTestCase(TestCase):
    def setUp(self):
        self.staff = User.objects.create_superuser('boss', password='pw-for-tests-1')
        self.client.force_login(self.staff)
        self.today = new_york_today()


class ReadOnlyAdminTests(AdminTestCase):
    def test_lists_open_but_nothing_can_be_added_changed_or_deleted(self):
        group = error_group(message='Shown in the list')
        screen = ScreenDay.objects.create(date=self.today, user=self.staff, route='/recap', views=2)
        api = RouteDay.objects.create(date=self.today, method='GET', route='workout-list', count=4, total_ms=400)
        for name, row in (('errorgroup', group), ('screenday', screen), ('routeday', api)):
            with self.subTest(name):
                listing = self.client.get(f'/admin/health/{name}/')
                self.assertEqual(listing.status_code, 200)
                self.assertNotContains(listing, f'/admin/health/{name}/add/')
                self.assertNotContains(listing, 'delete_selected')
                self.assertEqual(self.client.get(f'/admin/health/{name}/add/').status_code, 403)
                detail = self.client.get(f'/admin/health/{name}/{row.pk}/change/')
                self.assertEqual(detail.status_code, 200)
                self.assertNotContains(detail, 'name="_save"')
                self.assertEqual(self.client.post(f'/admin/health/{name}/{row.pk}/change/', {}).status_code, 403)
                self.assertEqual(self.client.post(f'/admin/health/{name}/{row.pk}/delete/', {'post': 'yes'}).status_code, 403)
        self.assertEqual((ErrorGroup.objects.count(), ScreenDay.objects.count(), RouteDay.objects.count()), (1, 1, 1))

    def test_filters_and_ordering(self):
        error_group(1, last_seen=timezone.now() - timedelta(days=2), message='Older')
        error_group(2, source='backend', message='Newer')
        page = self.client.get('/admin/health/errorgroup/').content.decode()
        self.assertLess(page.index('Newer'), page.index('Older'))
        only_backend = self.client.get('/admin/health/errorgroup/?source__exact=backend')
        self.assertContains(only_backend, 'Newer')
        self.assertNotContains(only_backend, 'Older')
        RouteDay.objects.create(date=self.today, method='GET', route='light-route', count=1, total_ms=10)
        RouteDay.objects.create(date=self.today, method='GET', route='heavy-route', count=1, total_ms=900)
        page = self.client.get('/admin/health/routeday/').content.decode()
        self.assertLess(page.index('heavy-route'), page.index('light-route'))
        self.assertEqual(self.client.get(f'/admin/health/routeday/?date__year={self.today.year}').status_code, 200)
        self.assertEqual(self.client.get(f'/admin/health/screenday/?date__year={self.today.year}').status_code, 200)


class SummaryAccessTests(TestCase):
    def test_anonymous_and_non_staff_go_to_the_admin_login(self):
        for login in (False, True):
            if login:
                self.client.force_login(User.objects.create_user('ann', password='pw-for-tests-1'))
            response = self.client.get(SUMMARY)
            self.assertEqual(response.status_code, 302)
            self.assertEqual(response['Location'], f'/admin/login/?next={SUMMARY}')

    def test_staff_sees_it_and_the_admin_index_links_to_it(self):
        staff = User.objects.create_user('staff', password='pw-for-tests-1', is_staff=True)
        self.client.force_login(staff)
        self.assertEqual(self.client.get(SUMMARY).status_code, 200)
        self.assertContains(self.client.get('/admin/'), f'href="{SUMMARY}"')


class SummaryPageTests(AdminTestCase):
    def seed(self):
        now = timezone.now()
        for n in range(17):
            error_group(n, count=100 - n, source='backend' if n % 2 else 'frontend')
        error_group(50, count=999, last_seen=now - timedelta(days=8), message='Too old to show')
        users = [User.objects.create_user(f'u{n}', password='pw-for-tests-1') for n in range(4)]
        for user in users[:3]:
            ScreenDay.objects.create(date=self.today, user=user, route='/', views=5)
            ScreenDay.objects.create(date=self.today - timedelta(days=1), user=user, route='/', views=1)
        ScreenDay.objects.create(date=self.today - timedelta(days=29), user=users[3], route='/recap', views=2)
        ScreenDay.objects.create(date=self.today - timedelta(days=30), user=users[3], route='/goals/new', views=9)
        for n in range(17):
            for days in (0, 1):
                RouteDay.objects.create(
                    date=self.today - timedelta(days=days), method='GET', route=f'route-{n:02d}', count=2,
                    total_ms=2 * (1000 - n * 10), max_ms=1500 - n, slow_count=1, error_count=0)
        RouteDay.objects.create(date=self.today - timedelta(days=7), method='GET', route='last-week', count=5, total_ms=50000)

    def test_empty_sections_say_so_calmly(self):
        data = summary.build_summary()
        self.assertEqual(data['errors']['notable'], 'No errors in the last 7 days.')
        self.assertEqual(data['screens']['notable'], 'No screen views in the last 30 days.')
        self.assertEqual(data['api']['notable'], 'No API requests in the last 7 days.')
        page = self.client.get(SUMMARY)
        for line in (data['errors']['notable'], data['screens']['notable'], data['api']['notable']):
            self.assertContains(page, line)
        self.assertEqual(list(data['screens']['not_opened']), sorted(set(FRONTEND_ROUTES) - {'/log', '/analytics/volume', '/dev/components'}))

    def test_errors_are_the_top_15_of_the_last_7_days_by_count(self):
        self.seed()
        rows = summary.build_summary()['errors']['rows']
        self.assertEqual([row['count'] for row in rows], list(range(100, 85, -1)))
        self.assertEqual(
            {key: rows[1][key] for key in ('message', 'source', 'route', 'release')},
            {'message': 'Problem 1', 'source': 'backend', 'route': '/workouts/:id', 'release': 'abc1234'})
        page = self.client.get(SUMMARY)
        self.assertContains(page, 'Problem 14')
        self.assertNotContains(page, 'Problem 15')
        self.assertNotContains(page, 'Too old to show')

    def test_screens_show_views_users_share_and_what_was_not_opened(self):
        self.seed()
        screens = summary.build_summary()['screens']
        self.assertEqual(screens['active_users'], 4)
        self.assertEqual(screens['rows'], [
            {'route': '/', 'views': 18, 'users': 3, 'share': 75},
            {'route': '/recap', 'views': 2, 'users': 1, 'share': 25},
        ])
        self.assertIn('/goals/new', screens['not_opened'])
        self.assertNotIn('/recap', screens['not_opened'])
        self.assertEqual(len(screens['not_opened']), len(FRONTEND_ROUTES) - 5)  # 2 opened, 3 are no screens
        page = self.client.get(SUMMARY)
        self.assertContains(page, '75%')
        self.assertContains(page, 'Not opened')

    def test_api_shows_the_15_slowest_and_requests_per_day(self):
        self.seed()
        api = summary.build_summary()['api']
        self.assertEqual(len(api['rows']), 15)
        self.assertEqual(api['rows'][0], {
            'method': 'GET', 'route': 'route-00', 'count': 4, 'avg_ms': 1000, 'max_ms': 1500, 'slow_pct': 50, 'errors': 0})
        self.assertEqual(api['rows'][-1]['route'], 'route-14')
        self.assertEqual(api['notable'], 'Slowest: GET route-00, 1000 ms average.')
        self.assertEqual(len(api['days']), 7)
        self.assertEqual(api['days'][0], {'date': self.today, 'count': 34})
        self.assertEqual(api['days'][1]['count'], 34)
        self.assertEqual(api['days'][6], {'date': self.today - timedelta(days=6), 'count': 0})
        self.assertNotContains(self.client.get(SUMMARY), 'last-week')

    def test_the_number_of_queries_does_not_grow_with_the_data(self):
        # session + user + errors + screens by route + active users + API by route + API by day
        with self.assertNumQueries(7):
            self.assertEqual(self.client.get(SUMMARY).status_code, 200)
        self.seed()
        with self.assertNumQueries(7):
            self.assertEqual(self.client.get(SUMMARY).status_code, 200)

    def test_everything_is_escaped(self):
        error_group(message='<script>alert(1)</script>', route='<b>r</b>', release='<i>')
        ScreenDay.objects.create(date=self.today, user=self.staff, route='<u>screen</u>', views=1)
        RouteDay.objects.create(date=self.today, method='<em>', route='<img src=x>', count=1, total_ms=5)
        page = self.client.get(SUMMARY).content.decode()
        for raw in ('<script>alert', '<b>r</b>', '<i>', '<u>screen', '<em>', '<img src=x>'):
            self.assertNotIn(raw, page)
        self.assertIn('&lt;script&gt;alert(1)&lt;/script&gt;', page)
        self.assertIn('&lt;img src=x&gt;', page)

    def test_it_shows_no_user_names(self):
        ScreenDay.objects.create(date=self.today, user=User.objects.create_user('quietperson'), route='/', views=1)
        error_group(last_user=User.objects.get(username='quietperson'))
        self.assertNotContains(self.client.get(SUMMARY), 'quietperson')


class NotOpenedTests(TestCase):
    def test_routes_nobody_can_stay_on_are_left_out(self):
        not_opened = summary.build_summary()['screens']['not_opened']
        for route in ('/log', '/analytics/volume', '/dev/components'):
            self.assertIn(route, FRONTEND_ROUTES)
            self.assertNotIn(route, not_opened)
        self.assertIn('/log/:draftId', not_opened)
        self.assertEqual(len(not_opened), len(FRONTEND_ROUTES) - 3)

    def test_a_redirect_route_with_views_still_shows_as_a_row(self):
        user = User.objects.create_user('u', password='pw-for-tests-1')
        ScreenDay.objects.create(date=new_york_today(), user=user, route='/log', views=2)
        screens = summary.build_summary()['screens']
        self.assertEqual([row['route'] for row in screens['rows']], ['/log'])
        self.assertIn(f'1 of 1 active user (100%). {len(FRONTEND_ROUTES) - 3} known screens were not opened.',
                      screens['notable'])


class MoreAccessTests(TestCase):
    LISTS = ('/admin/health/errorgroup/', '/admin/health/screenday/', '/admin/health/routeday/')

    def assert_sent_to_login(self, response):
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response['Location'], f'/admin/login/?next={SUMMARY}')

    def test_inactive_staff_goes_to_the_admin_login(self):
        self.client.force_login(User.objects.create_user('gone', password='pw-for-tests-1', is_staff=True, is_active=False))
        self.assert_sent_to_login(self.client.get(SUMMARY))

    def test_a_jwt_without_a_session_is_not_enough(self):
        from rest_framework_simplejwt.tokens import AccessToken
        for is_staff in (False, True):
            user = User.objects.create_user(f'jwt{is_staff}', password='pw-for-tests-1', is_staff=is_staff, is_superuser=is_staff)
            token = AccessToken.for_user(user)
            self.assert_sent_to_login(self.client.get(SUMMARY, HTTP_AUTHORIZATION=f'Bearer {token}'))

    def test_the_bulk_delete_action_deletes_nothing(self):
        user = User.objects.create_superuser('root', password='pw-for-tests-1')
        self.client.force_login(user)
        today = new_york_today()
        rows = (error_group(), ScreenDay.objects.create(date=today, user=user, route='/', views=1),
                RouteDay.objects.create(date=today, method='GET', route='workout-list', count=1, total_ms=10, max_ms=10))
        for url, row in zip(self.LISTS, rows):
            response = self.client.post(url, {'action': 'delete_selected', '_selected_action': [row.pk], 'post': 'yes'})
            self.assertIn(response.status_code, (200, 302, 403))
            self.assertTrue(type(row).objects.filter(pk=row.pk).exists())

    def test_staff_without_model_permissions_sees_the_summary_without_dead_links(self):
        from django.contrib.auth.models import Permission
        error_group()
        staff = User.objects.create_user('staff', password='pw-for-tests-1', is_staff=True)
        self.client.force_login(staff)
        response = self.client.get(SUMMARY)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Problem 0')
        self.assertNotContains(response, 'href="/admin/health/"')
        self.assertNotContains(response, 'href="/admin/health/errorgroup/"')
        for url in self.LISTS:
            self.assertEqual(self.client.get(url).status_code, 403)
        staff.user_permissions.add(Permission.objects.get(codename='view_errorgroup'))
        response = self.client.get(SUMMARY)
        self.assertContains(response, 'href="/admin/health/"')
        self.assertContains(response, 'href="/admin/health/errorgroup/"')


class PhoneWidthTests(TestCase):
    def test_every_table_sits_in_its_own_scroll_box(self):
        user = User.objects.create_superuser('root', password='pw-for-tests-1')
        self.client.force_login(user)
        today = new_york_today()
        error_group()
        ScreenDay.objects.create(date=today, user=user, route='/', views=1)
        RouteDay.objects.create(date=today, method='GET', route='workout-list', count=1, total_ms=10, max_ms=10)
        page = self.client.get(SUMMARY).content.decode().split('id="content-main"')[1]
        self.assertEqual(page.count('<table'), 4)
        self.assertEqual(page.count('<div class="hs-scroll"'), 4)
        self.assertIn('<ul class="hs-not-opened">', page)

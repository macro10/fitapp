import json
import re
import tempfile
from datetime import datetime, timedelta
from io import StringIO
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

import requests
from django.contrib.auth.models import User
from django.core.management import call_command
from django.db import DatabaseError, transaction
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APITestCase

from .models import (
    Crew, CrewInvitation, CrewMember, FriendRequest, Kudos, NotificationSettings, PushOutbox, PushSubscription, Workout,
    WorkoutComment,
)
from .services import push_client, push_sender
from .services.friendship_service import FriendshipService
from .services.push_client import FAILED, GONE, SENT

NEW_YORK = ZoneInfo('America/New_York')


def make_keys():
    out = StringIO()
    call_command('make_vapid_keys', stdout=out)
    return dict(re.findall(r'^(VAPID_\w+_KEY)=(\S+)$', out.getvalue(), re.M))


KEYS = {**make_keys(), 'VAPID_SUBJECT': 'mailto:owner@example.com'}
# What a browser sends: its own P-256 point, and 16 random bytes
P256DH = make_keys()['VAPID_PUBLIC_KEY']
AUTH = 'AAECAwQFBgcICQoLDA0ODw'


def quiet_log():
    return mock.patch.object(push_client.logger, 'warning')


def endpoint_of(name):
    return f'https://fcm.googleapis.com/fcm/send/{name}'


def subscription(name='phone', time_zone='America/New_York', **changes):
    return {
        'endpoint': endpoint_of(name), 'keys': {'p256dh': P256DH, 'auth': AUTH}, 'time_zone': time_zone, **changes,
    }


@override_settings(**KEYS)
class PushTestCase(APITestCase):
    """`me` has a phone with notifications on; Ging, Noah and Ana are friends. It is Wednesday noon in New York."""

    def setUp(self):
        self.me, self.ging, self.noah, self.ana, self.stranger = (
            User.objects.create_user(username=name, password='password123')
            for name in ('Me', 'Ging', 'Noah', 'Ana', 'Stranger')
        )
        for friend in (self.ging, self.noah, self.ana):
            FriendshipService.make_friends(self.me, friend)
        self.now = datetime(2026, 12, 16, 12, 0, tzinfo=NEW_YORK)
        clock = mock.patch('django.utils.timezone.now', side_effect=lambda: self.now)
        clock.start()
        self.addCleanup(clock.stop)
        self.sent = []
        self.answers = {}  # endpoint name -> what its push service answers
        service = mock.patch.object(push_sender, 'post_push', side_effect=self.receive)
        service.start()
        self.addCleanup(service.stop)
        self.workout = Workout.objects.create(user=self.me, name='Back Workout')
        self.register()

    def receive(self, device, message, ttl):
        name = device.endpoint.rsplit('/', 1)[1]
        self.sent.append((name, message, ttl))
        return self.answers.get(name, SENT)

    def call(self, method, path, data=None, user=None, status=200):
        self.client.force_authenticate(user or self.me)
        response = getattr(self.client, method)(f'/api/{path}', data, format='json')
        self.assertEqual(response.status_code, status, response.content)
        return response.data

    def register(self, name='phone', user=None, status=200, **changes):
        return self.call('post', 'push/subscriptions/', subscription(name, **changes), user, status)

    def switch(self, **switches):
        return self.call('put', 'push/settings/', switches)

    def comment(self, user, text='so secret', workout=None, status=201):
        client_id = f'00000000-0000-4000-8000-{WorkoutComment.objects.count():012d}'
        workout = workout or self.workout
        return self.call('post', f'feed/workouts/{workout.id}/comments/', {'text': text, 'client_id': client_id},
                         user, status)

    def react(self, user, kind='fire'):
        return self.call('put', f'feed/workouts/{self.workout.id}/kudos/', {'kind': kind}, user)

    def invite(self, *members):
        crew = Crew.objects.create(name='Iron Crew', started_on=self.now.date())
        for member in members:
            CrewMember.objects.create(crew=crew, user=member, joined_on=self.now.date())
            self.call('put', f'crew/invited/{self.me.id}/?today={self.now.date()}', user=member)
        return crew

    def later(self, **delta):
        self.now += timedelta(**delta)

    def bodies(self):
        """Sends what is due now; returns the texts that went out by this."""
        self.sent.clear()
        push_sender.send_due()
        return [message['body'] for _, message, _ in self.sent]


class PushAPITests(PushTestCase):
    def test_overview(self):
        self.assertEqual(self.call('get', 'push/', user=self.ging), {
            'available': True,
            'public_key': KEYS['VAPID_PUBLIC_KEY'],
            'settings': {'comments': True, 'requests': True, 'reactions': False},
        })

    def test_settings_are_the_users_own_and_change_one_by_one(self):
        self.assertEqual(self.switch(reactions=True)['settings'],
                         {'comments': True, 'requests': True, 'reactions': True})
        self.assertEqual(self.switch(comments=False)['settings'],
                         {'comments': False, 'requests': True, 'reactions': True})
        self.assertFalse(self.call('get', 'push/', user=self.ging)['settings']['reactions'])
        self.call('put', 'push/settings/', {'comments': 'maybe'}, status=400)

    def test_needs_a_login(self):
        self.client.force_authenticate(None)
        for method, path in (('get', ''), ('put', 'settings/'), ('post', 'subscriptions/'),
                             ('post', 'subscriptions/remove/')):
            self.assertEqual(getattr(self.client, method)(f'/api/push/{path}').status_code, 401, path)

    def test_off_without_usable_keys(self):
        other = make_keys()
        for broken in (
            {'VAPID_PUBLIC_KEY': ''}, {'VAPID_PRIVATE_KEY': ''}, {'VAPID_SUBJECT': ''},
            {'VAPID_SUBJECT': 'owner@example.com'}, {'VAPID_PRIVATE_KEY': 'nonsense'}, {'VAPID_PRIVATE_KEY': 'ä'},
            {'VAPID_PRIVATE_KEY': 'A' * 43}, {'VAPID_PUBLIC_KEY': other['VAPID_PUBLIC_KEY']},
        ):
            with self.subTest(broken=broken), override_settings(**broken), quiet_log():
                overview = self.call('get', 'push/')
                self.assertEqual((overview['available'], overview['public_key']), (False, None))
                self.assertFalse(self.register('tablet')['available'])
                self.assertEqual(PushSubscription.objects.count(), 1)
                self.comment(self.ging)
                self.assertFalse(PushOutbox.objects.exists())
                self.assertEqual(self.bodies(), [])

    def test_only_known_push_services(self):
        for good in ('https://web.push.apple.com/Qabc-_d', 'https://updates.push.services.mozilla.com/wpush/v2/gA',
                     'https://wns2-by3p.notify.windows.com/w/?token=BQ%2f', endpoint_of('a:b')):
            self.register(endpoint=good)
        for bad in (
            'http://fcm.googleapis.com/fcm/send/a', 'https://example.com/a', 'https://127.0.0.1/a',
            'https://fcm.googleapis.com.evil.com/a', 'https://evilfcm.googleapis.com/a', 'https://push.apple.com/a',
            'https://evilpush.apple.com/a', 'https://.push.apple.com/a', 'https://fcm.googleapis.com:8443/a',
            'https://fcm.googleapis.com:443/a', 'https://me@fcm.googleapis.com/a', 'https://me:pw@fcm.googleapis.com/a',
            'https://fcm.googleapis.com\\@evil.com/a', 'https://evil.com#.push.apple.com/a',
            'https://evil.com/.push.apple.com/', 'https://evil.com?.push.apple.com/a', 'https://fcm.googleapis.com',
            'https://fcm.googleapis.com/a b', 'https://fcm.googleapis.com/a\nHost: x', 'https://fcm.googleapis.com/ä',
            'https://fcm.googleapis.com/' + 'a' * 1000, 'file:///etc/passwd', '', None, 5, ['x'],
        ):
            with self.subTest(bad=bad):
                self.register(status=400, endpoint=bad)
        self.assertEqual(PushSubscription.objects.count(), 5)

    def test_unusable_keys_and_zones_are_refused(self):
        for keys in (None, {}, {'p256dh': P256DH}, {'p256dh': P256DH, 'auth': 'short'},
                     {'p256dh': 'B' + 'A' * 86, 'auth': AUTH}, {'p256dh': P256DH + '!', 'auth': AUTH}):
            with self.subTest(keys=keys):
                self.register('new', status=400, keys=keys)
        for zone in ('', 'Mars/Base', '../etc/passwd', 'America', None):
            with self.subTest(zone=zone):
                self.register('new', status=400, time_zone=zone)
        self.register('new', keys={'p256dh': P256DH + '=', 'auth': AUTH + '=='})

    def test_registering_again_changes_the_one_row(self):
        self.register(time_zone='Asia/Tokyo')
        self.assertEqual(PushSubscription.objects.get().time_zone, 'Asia/Tokyo')

    def test_at_most_ten_devices_the_newest(self):
        for i in range(11):
            self.later(minutes=1)
            self.register(f'device{i}')
        names = {d.endpoint.rsplit('/', 1)[1] for d in self.me.push_subscriptions.all()}
        self.assertEqual(names, {f'device{i}' for i in range(1, 11)})

    def test_remove_own_only_and_idempotent(self):
        body = {'endpoint': endpoint_of('phone')}
        self.call('post', 'push/subscriptions/remove/', body, self.ging, 204)
        self.assertEqual(PushSubscription.objects.count(), 1)
        for _ in range(2):
            self.call('post', 'push/subscriptions/remove/', body, status=204)
        self.assertEqual(PushSubscription.objects.count(), 0)
        self.call('post', 'push/subscriptions/remove/', {}, status=400)


class PushSendingTests(PushTestCase):
    def test_a_friends_comment(self):
        self.comment(self.ging)
        self.assertEqual(self.bodies(), ['Ging commented on your Back Workout'])
        name, message, _ = self.sent[0]
        self.assertEqual((name, message), ('phone', {
            'title': 'FitApp', 'body': 'Ging commented on your Back Workout',
            'url': f'/friends/workouts/{self.workout.id}', 'tag': f'comments-{self.workout.id}',
        }))
        self.assertNotIn('secret', json.dumps(message))
        self.assertEqual(self.bodies(), [])

    def test_the_other_kinds(self):
        self.switch(reactions=True)
        self.react(self.ging)
        self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 201)
        crew = self.invite(self.noah, self.ana)
        self.assertEqual(self.bodies(), [
            'Ging reacted to your Back Workout', 'Stranger wants to be friends',
            'Noah and 1 other invited you to Iron Crew',
        ])
        self.assertEqual([(m['url'], m['tag']) for _, m, _ in self.sent], [
            (f'/friends/workouts/{self.workout.id}', f'reactions-{self.workout.id}'),
            ('/friends/manage', f'friend-request-{self.stranger.id}'), ('/friends/crew', f'crew-{crew.id}'),
        ])

    def test_nobody_hears_of_their_own_or_anothers_workout(self):
        self.register('gings', self.ging)
        self.comment(self.me)
        theirs = Workout.objects.create(user=self.ging, name='Leg Workout')
        self.comment(self.me, workout=theirs)
        self.assertEqual(self.bodies(), ['Me commented on your Leg Workout'])
        self.assertEqual(self.sent[0][0], 'gings')

    def test_a_request_sent_twice_and_a_changed_reaction_are_no_news(self):
        self.switch(reactions=True)
        self.react(self.ging)
        self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 201)
        self.assertEqual(len(self.bodies()), 2)
        self.later(minutes=11)
        self.react(self.ging, 'strong')
        self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 200)
        self.assertEqual(self.bodies(), [])

    def test_switches(self):
        self.react(self.ging)
        self.assertEqual(self.bodies(), [])  # off until turned on
        self.switch(reactions=True, requests=False, comments=False)
        self.comment(self.ging)
        self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 201)
        self.invite(self.ging)
        self.switch(requests=True, comments=True)
        self.assertEqual(self.bodies(), [])  # they came while it was off

    def test_gone_before_it_is_sent(self):
        """Each is checked again when it is sent."""
        def comment():
            self.comment(self.ging)

        def seen():
            self.later(seconds=1)
            self.call('post', 'social/seen/', status=204)

        cases = {
            'deleted comment': (comment, lambda: WorkoutComment.objects.all().delete()),
            'deleted workout': (comment, lambda: self.workout.delete()),
            'unfriended': (comment, lambda: self.call('delete', f'friends/{self.ging.id}/', status=204)),
            'seen in the app': (comment, seen),
            'switched off': (comment, lambda: self.switch(comments=False)),
            'account closed': (comment, lambda: User.objects.filter(pk=self.me.pk).update(is_active=False)),
            'turned off on the device': (comment, lambda: self.call(
                'post', 'push/subscriptions/remove/', {'endpoint': endpoint_of('phone')}, status=204)),
            'reaction taken back': (lambda: self.react(self.ging), lambda: self.call(
                'delete', f'feed/workouts/{self.workout.id}/kudos/', user=self.ging)),
            'unfriended after a reaction': (lambda: self.react(self.ging), lambda: self.call(
                'delete', f'friends/{self.me.id}/', user=self.ging, status=204)),
            'request cancelled': (lambda: self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 201),
                                  lambda: FriendRequest.objects.all().delete()),
            'invitation withdrawn': (lambda: self.invite(self.ging), lambda: self.call(
                'delete', f'crew/invited/{self.me.id}/?today=2026-12-16', user=self.ging)),
            'unfriended after an invitation': (lambda: self.invite(self.ging), lambda: self.call(
                'delete', f'friends/{self.ging.id}/', status=204)),
        }
        self.switch(reactions=True)
        for name, (happen, undo) in cases.items():
            with self.subTest(name), transaction.atomic():
                happen()
                self.assertEqual(PushOutbox.objects.count(), 1)
                undo()
                self.assertEqual(self.bodies(), [])
                self.assertFalse(PushOutbox.objects.filter(due_at__isnull=False).exists())
                transaction.set_rollback(True)
            self.me.refresh_from_db()
            self.workout = Workout.objects.get(user=self.me)

    def test_the_previous_user_of_a_device_gets_nothing_there(self):
        self.comment(self.ging)
        self.register('phone', self.ana)
        self.assertEqual(self.bodies(), [])
        self.assertEqual(PushSubscription.objects.get().user, self.ana)
        self.comment(self.noah)
        self.assertEqual(self.bodies(), [])

    def test_a_device_that_changes_hands_while_sending(self):
        self.register('tablet')
        self.comment(self.ging)

        def receive(device, message, ttl):
            PushSubscription.objects.exclude(pk=device.pk).update(user=self.ana)
            return self.receive(device, message, ttl)

        with mock.patch.object(push_sender, 'post_push', side_effect=receive):
            self.assertEqual(len(self.bodies()), 1)

    def test_without_a_device_nothing_is_kept(self):
        self.register('phone', self.ana)
        self.comment(self.ging)
        self.assertFalse(PushOutbox.objects.exists())


class PushFailureTests(PushTestCase):
    def test_a_dead_device_goes_the_others_get_it(self):
        self.register('tablet')
        self.answers['phone'] = GONE
        self.comment(self.ging)
        self.assertEqual(len(self.bodies()), 2)
        self.assertEqual(PushSubscription.objects.get().endpoint, endpoint_of('tablet'))

    def test_three_tries_only_where_it_failed(self):
        self.register('tablet')
        self.answers['phone'] = FAILED
        self.comment(self.ging)
        tries = []
        for _ in range(10):
            self.bodies()
            tries.append([name for name, _, _ in self.sent])
            self.later(minutes=1)
        self.assertCountEqual(tries[0], ['phone', 'tablet'])
        self.assertEqual([t for t in tries[1:] if t], [['phone'], ['phone']])

    def test_a_retry_checks_again(self):
        self.answers['phone'] = FAILED
        self.comment(self.ging)
        self.bodies()
        WorkoutComment.objects.all().delete()
        self.later(minutes=5)
        self.assertEqual(self.bodies(), [])

    def test_one_that_breaks_does_not_hold_up_the_rest(self):
        self.comment(self.ging)
        self.register('anas', self.ana)
        self.comment(self.ging, workout=Workout.objects.create(user=self.ana, name='Leg Workout'), status=404)
        FriendshipService.make_friends(self.ana, self.ging)
        self.comment(self.ging, workout=Workout.objects.get(user=self.ana))
        real = push_sender._message

        def message(rows):
            if rows[0].user_id == self.me.pk:
                raise ValueError('broken')
            return real(rows)

        with mock.patch.object(push_sender, '_message', side_effect=message), self.assertLogs('workouts', 'ERROR'):
            self.assertEqual(self.bodies(), ['Ging commented on your Leg Workout'])

    def test_a_day_old_is_dropped(self):
        self.comment(self.ging)
        self.later(hours=25)
        self.assertEqual(self.bodies(), [])
        self.assertFalse(PushOutbox.objects.exists())

    def test_the_request_goes_on_when_the_outbox_fails(self):
        self.switch(reactions=True)
        with mock.patch.object(PushOutbox.objects, 'create', side_effect=DatabaseError), \
                self.assertLogs('workouts', 'ERROR') as logs:
            self.comment(self.ging)
            self.react(self.ging)
            self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 201)
            self.invite(self.ging)
        self.assertEqual((WorkoutComment.objects.count(), Kudos.objects.count(), FriendRequest.objects.count(),
                          CrewInvitation.objects.count()), (1, 1, 1, 1))
        self.assertNotIn('secret', ''.join(logs.output))

    def test_the_request_never_calls_the_push_service(self):
        with mock.patch.object(push_sender, 'wake', side_effect=RuntimeError("can't start new thread")) as wake, \
                self.assertLogs('django', 'ERROR'), self.captureOnCommitCallbacks(execute=True):
            self.comment(self.ging)
            wake.assert_not_called()
        wake.assert_called_once()
        self.assertEqual(self.sent, [])

    def test_tests_never_start_the_thread(self):
        with mock.patch('threading.Thread.start') as start:
            push_sender.wake()
        start.assert_not_called()


class PushGroupingTests(PushTestCase):
    def test_the_first_at_once_the_rest_as_one(self):
        self.comment(self.ging)
        self.assertEqual(self.bodies(), ['Ging commented on your Back Workout'])
        for user in (self.noah, self.noah, self.ana, self.ging):
            self.later(minutes=1)
            self.comment(user)
            self.assertEqual(self.bodies(), [])
        self.later(minutes=5, seconds=59)
        self.assertEqual(self.bodies(), [])
        self.later(seconds=1)
        self.assertEqual(self.bodies(), ['Noah and 2 others commented on your Back Workout'])
        self.assertEqual(self.sent[0][1]['tag'], f'comments-{self.workout.id}')
        self.later(minutes=9)
        self.comment(self.ana)
        self.assertEqual(self.bodies(), [])
        self.later(minutes=1)
        self.assertEqual(self.bodies(), ['Ana commented on your Back Workout'])

    def test_counts_only_what_is_still_there(self):
        self.comment(self.ging)
        self.bodies()
        for user in (self.noah, self.ana, self.ging):
            self.comment(user)
        self.call('delete', f'friends/{self.noah.id}/', status=204)
        self.later(minutes=10)
        self.assertEqual(self.bodies(), ['Ana and 1 other commented on your Back Workout'])

    def test_per_workout_and_kind(self):
        self.switch(reactions=True)
        other = Workout.objects.create(user=self.me, name='Leg Workout')
        self.comment(self.ging)
        self.bodies()
        self.react(self.ging)
        self.comment(self.ging, workout=other)
        self.assertEqual(self.bodies(), ['Ging reacted to your Back Workout', 'Ging commented on your Leg Workout'])

    def test_asking_and_cancelling_again_and_again_is_one(self):
        def ask():
            sent = self.call('post', 'friend-requests/', {'username': 'Me'}, self.stranger, 201)
            return sent['request']['id']

        first = ask()
        self.assertEqual(self.bodies(), ['Stranger wants to be friends'])
        self.call('delete', f'friend-requests/{first}/', user=self.stranger, status=204)
        ask()
        self.assertEqual(self.bodies(), [])
        self.later(minutes=10)
        self.assertEqual(self.bodies(), ['Stranger wants to be friends'])

    def test_one_that_never_went_out_holds_nothing_up(self):
        self.comment(self.ging)
        WorkoutComment.objects.all().delete()
        self.assertEqual(self.bodies(), [])
        self.comment(self.noah)
        self.assertEqual(self.bodies(), ['Noah commented on your Back Workout'])

    def test_when_to_look_again(self):
        self.assertIsNone(push_sender.send_due())
        self.comment(self.ging)
        push_sender.send_due()
        self.later(minutes=4)
        self.comment(self.noah)
        self.assertEqual(push_sender.send_due(), 360)


class QuietHoursTests(PushTestCase):
    def test_from_ten_to_eight_nothing_is_sent_or_kept(self):
        for hour, minute, heard in ((21, 59, True), (22, 0, False), (0, 0, False), (7, 59, False), (8, 0, True)):
            with self.subTest(hour=hour, minute=minute):
                PushOutbox.objects.all().delete()
                self.now = datetime(2026, 12, 16, hour, minute, tzinfo=NEW_YORK)
                self.comment(self.ging)
                self.assertEqual(len(self.bodies()), int(heard))
        PushOutbox.objects.all().delete()
        self.now = datetime(2026, 12, 16, 7, 59, tzinfo=NEW_YORK)
        self.comment(self.ging)
        self.bodies()
        self.later(minutes=1)
        self.assertEqual(self.bodies(), [])

    def test_each_device_in_its_own_zone(self):
        self.register('tokyo', time_zone='Asia/Tokyo')  # 2 am there
        self.register('london', time_zone='Europe/London')  # 5 pm
        self.comment(self.ging)
        self.bodies()
        self.assertCountEqual([name for name, _, _ in self.sent], ['phone', 'london'])

    def test_waiting_into_the_night_is_not_sent(self):
        self.now = datetime(2026, 12, 16, 21, 55, tzinfo=NEW_YORK)
        self.comment(self.ging)
        self.assertEqual(len(self.bodies()), 1)
        self.comment(self.noah)
        self.later(minutes=10)
        self.assertEqual(self.bodies(), [])

    def test_the_push_service_forgets_it_when_the_night_begins(self):
        self.now = datetime(2026, 12, 16, 21, 0, tzinfo=NEW_YORK)
        self.comment(self.ging)
        self.bodies()
        self.assertEqual(self.sent[0][2], 3600)


@override_settings(**KEYS)
class PushClientTests(SimpleTestCase):
    def setUp(self):
        self.device = PushSubscription(endpoint=endpoint_of('phone'), p256dh=P256DH, auth=AUTH)

    def post(self, status=201, error=None, **headers):
        self.requests = []

        def send(adapter, request, **kwargs):
            self.requests.append((request, kwargs))
            if error:
                raise error
            response = requests.Response()
            response.status_code, response.request, response.url = status, request, request.url
            response.headers.update(headers)
            response._content = b''
            return response

        with mock.patch('requests.adapters.HTTPAdapter.send', send):
            return push_client.post_push(self.device, {'body': 'Ging commented'}, 60)

    def test_one_encrypted_signed_post(self):
        self.assertEqual(self.post(), SENT)
        (request, kwargs), = self.requests
        self.assertEqual((request.method, request.url, kwargs['timeout']), ('POST', self.device.endpoint, 5))
        self.assertEqual((request.headers['ttl'], request.headers['content-encoding']), ('60', 'aes128gcm'))
        self.assertTrue(request.headers['Authorization'].startswith('vapid t='))
        self.assertTrue(request.headers['Authorization'].endswith(KEYS['VAPID_PUBLIC_KEY']))
        self.assertNotIn(b'Ging', request.body)

    def test_the_answers(self):
        for status, result in ((200, SENT), (404, GONE), (410, GONE), (400, FAILED), (429, FAILED), (500, FAILED)):
            with self.subTest(status=status), quiet_log():
                self.assertEqual(self.post(status), result)

    def test_redirects_are_not_followed(self):
        with quiet_log():
            answer = self.post(307, Location='https://127.0.0.1/admin')
        self.assertEqual(answer, FAILED)
        self.assertEqual(len(self.requests), 1)

    def test_a_failure_is_an_answer_and_the_log_has_no_endpoint(self):
        with self.assertLogs('workouts', 'WARNING') as logs:
            self.assertEqual(self.post(error=requests.ConnectionError(self.device.endpoint)), FAILED)
        self.assertNotIn(self.device.endpoint, ''.join(logs.output))

    def test_any_other_address_is_never_called(self):
        self.device.endpoint = 'https://127.0.0.1/a'
        self.assertEqual(self.post(), GONE)
        self.assertEqual(self.requests, [])


class ServiceWorkerTests(SimpleTestCase):
    def test_served_fresh_from_the_root(self):
        with tempfile.TemporaryDirectory() as folder, override_settings(SERVICE_WORKER_FILE=Path(folder) / 'sw.js'):
            self.assertEqual(self.client.get('/sw.js').status_code, 404)  # never the app's page
            (Path(folder) / 'sw.js').write_text('// worker')
            response = self.client.get('/sw.js')
        self.assertEqual((response.status_code, response.content), (200, b'// worker'))
        self.assertEqual(response['Content-Type'], 'text/javascript')
        self.assertEqual(response['Cache-Control'], 'no-cache')

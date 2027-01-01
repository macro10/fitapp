"""Replies to comments and likes on them (social-feed 03)."""
import uuid

from django.contrib.auth.models import User
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import CommentLike, Workout, WorkoutComment
from .services.comment_service import MAX_COMMENTS_PER_MINUTE
from .services.friendship_service import FriendshipService
from .tests_push import PushTestCase


class CommentTestCase(APITestCase):
    """Noah owns the workout; Me and Ana are his friends, but not each other's."""

    def setUp(self):
        self.noah, self.me, self.ana, self.stranger = (
            User.objects.create_user(username=name, password='pw') for name in ('noah', 'me', 'ana', 'stranger')
        )
        FriendshipService.make_friends(self.me, self.noah)
        FriendshipService.make_friends(self.ana, self.noah)
        self.workout = Workout.objects.create(user=self.noah, name='W', total_volume=0)
        self.url = self.url_of(self.workout)

    def url_of(self, workout):
        return f'/api/feed/workouts/{workout.id}/comments/'

    def send(self, user, text='Hi', reply_to=None, client_id=None, url=None):
        self.client.force_authenticate(user)
        body = {'text': text, 'client_id': str(client_id or uuid.uuid4())}
        if reply_to is not None:
            body['reply_to'] = reply_to
        return self.client.post(url or self.url, body, format='json')

    def add(self, user, text='Hi', reply_to=None):
        res = self.send(user, text, reply_to)
        self.assertEqual(res.status_code, 201, res.data)
        return res.data

    def comments(self, user):
        self.client.force_authenticate(user)
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        return res.data['comments']

    def texts(self, user):
        return [c['text'] for c in self.comments(user)]

    def delete(self, user, comment_id):
        self.client.force_authenticate(user)
        return self.client.delete(f'{self.url}{comment_id}/').status_code

    def like(self, user, comment_id, method='put', url=None):
        self.client.force_authenticate(user)
        return getattr(self.client, method)(f'{url or self.url}{comment_id}/like/')

    def feed_item(self, user):
        self.client.force_authenticate(user)
        return next(i for i in self.client.get('/api/feed/').data['results'] if i['workout_id'] == self.workout.id)

    def new_comments(self, user):
        self.client.force_authenticate(user)
        return self.client.get('/api/social/badge/').data['new_comments']

    def unfriend(self, user):
        self.client.force_authenticate(self.noah)
        self.assertEqual(self.client.delete(f'/api/friends/{user.id}/').status_code, 204)


class CommentReplyTests(CommentTestCase):
    def test_a_top_comment_answers_nobody(self):
        top = self.add(self.me)
        self.assertEqual((top['parent_id'], top['reply_to']), (None, None))

    def test_a_reply_lands_under_the_comment_and_names_its_writer(self):
        top = self.add(self.me, 'Top')
        self.add(self.noah, 'Later top')
        reply = self.add(self.ana, 'Reply', top['id'])
        self.assertEqual(reply['parent_id'], top['id'])
        self.assertEqual(reply['reply_to'], {'id': self.me.id, 'username': 'me'})
        self.assertEqual(self.texts(self.noah), ['Top', 'Later top', 'Reply'])  # oldest first
        self.assertEqual(self.comments(self.ana)[2], reply)

    def test_a_reply_to_a_reply_lands_under_the_same_comment(self):
        top = self.add(self.me)
        first = self.add(self.ana, reply_to=top['id'])
        second = self.add(self.noah, reply_to=first['id'])
        self.assertEqual(second['parent_id'], top['id'])
        self.assertEqual(second['reply_to']['username'], 'ana')

    def test_sending_a_reply_twice_makes_one(self):
        top, client_id = self.add(self.me), uuid.uuid4()
        first = self.send(self.ana, 'Reply', top['id'], client_id)
        again = self.send(self.ana, 'Reply', top['id'], client_id)
        self.assertEqual((first.status_code, again.status_code), (201, 200))
        self.assertEqual(first.data, again.data)
        self.assertEqual(WorkoutComment.objects.count(), 2)

    def test_a_retry_that_names_another_comment_gives_the_first_reply(self):
        top, other, client_id = self.add(self.me), self.add(self.noah), uuid.uuid4()
        first = self.send(self.ana, 'Reply', top['id'], client_id)
        again = self.send(self.ana, 'Reply', other['id'], client_id)
        self.assertEqual((first.status_code, again.status_code), (201, 200))
        self.assertEqual(again.data, first.data)
        self.assertEqual(again.data['parent_id'], top['id'])
        self.assertEqual(WorkoutComment.objects.count(), 3)

    def test_every_comment_that_cant_be_answered_gives_the_same_404(self):
        elsewhere = Workout.objects.create(user=self.noah, name='Other', total_volume=0)
        other = self.send(self.noah, url=self.url_of(elsewhere)).data['id']
        hidden = self.add(self.ana)['id']
        under_hidden = self.add(self.noah, reply_to=hidden)['id']
        self.unfriend(self.ana)
        answers = [self.send(self.me, reply_to=i) for i in (999999, other, hidden, under_hidden)]
        self.assertEqual([a.status_code for a in answers], [404] * 4)
        self.assertEqual([a.data for a in answers], [answers[0].data] * 4)
        self.assertEqual(self.texts(self.me), [])

    def test_a_stranger_cant_reply(self):
        top = self.add(self.me)['id']
        self.assertEqual(self.send(self.stranger, reply_to=top).data, self.send(self.stranger).data)
        self.assertEqual(self.send(self.stranger, reply_to=top).status_code, 404)

    def test_reply_to_must_be_an_id_and_null_is_a_top_comment(self):
        self.client.force_authenticate(self.me)
        for wrong in ('x', 0, [1]):
            body = {'text': 'Hi', 'client_id': str(uuid.uuid4()), 'reply_to': wrong}
            self.assertEqual(self.client.post(self.url, body, format='json').status_code, 400, wrong)
        body = {'text': 'Hi', 'client_id': str(uuid.uuid4()), 'reply_to': None}
        self.assertEqual(self.client.post(self.url, body, format='json').data['parent_id'], None)

    def test_replies_count_for_the_limit_per_minute(self):
        top = self.add(self.me)['id']
        for _ in range(MAX_COMMENTS_PER_MINUTE):
            self.add(self.ana, reply_to=top)
        self.assertEqual(self.send(self.ana, reply_to=top).status_code, 429)

    def test_deleting_a_comment_deletes_its_replies(self):
        top, kept = self.add(self.me)['id'], self.add(self.me, 'Kept')['id']
        reply = self.add(self.ana, reply_to=top)['id']
        self.add(self.noah, reply_to=reply)
        self.like(self.noah, reply)
        self.assertEqual(self.delete(self.ana, top), 404)  # neither hers nor her workout
        self.assertEqual(self.delete(self.me, top), 204)
        self.assertEqual(list(WorkoutComment.objects.values_list('id', flat=True)), [kept])
        self.assertEqual(CommentLike.objects.count(), 0)

    def test_deleting_a_reply_keeps_the_others(self):
        top = self.add(self.me, 'Top')['id']
        reply = self.add(self.ana, 'Reply', top)['id']
        self.add(self.me, 'Answer', reply)
        self.assertEqual(self.delete(self.me, reply), 404)
        self.assertEqual(self.delete(self.noah, reply), 204)  # his workout
        self.assertEqual(self.texts(self.me), ['Top', 'Answer'])

    def test_a_hidden_comment_hides_its_replies_everywhere(self):
        top = self.add(self.ana, 'Top')['id']
        self.add(self.me, 'Reply', top)
        self.add(self.noah, 'Own reply', top)
        self.assertEqual(self.feed_item(self.me)['comment_count'], 3)
        self.unfriend(self.ana)
        self.assertEqual(self.texts(self.me), [])
        item = self.feed_item(self.me)
        self.assertEqual((item['comment_count'], item['latest_comment']), (0, None))
        self.assertEqual(self.new_comments(self.noah), 0)
        FriendshipService.make_friends(self.ana, self.noah)
        self.assertEqual(self.texts(self.me), ['Top', 'Reply', 'Own reply'])

    def test_an_ex_friend_is_not_named_by_a_reply_to_them(self):
        top = self.add(self.noah, 'Top')['id']
        reply = self.add(self.ana, 'Reply', top)['id']
        self.add(self.me, 'Answer', reply)
        self.unfriend(self.ana)
        listed = self.comments(self.me)
        self.assertEqual([c['text'] for c in listed], ['Top', 'Answer'])
        self.assertEqual((listed[1]['parent_id'], listed[1]['reply_to']), (top, None))

    def test_the_badge_counts_replies_to_ones_own_comments(self):
        top = self.add(self.me)['id']
        self.add(self.ana, reply_to=top)
        self.add(self.me, reply_to=top)  # to oneself
        self.add(self.ana)
        self.assertEqual(self.new_comments(self.me), 1)
        self.assertEqual(self.new_comments(self.noah), 4)
        self.assertEqual(self.new_comments(self.ana), 0)
        self.client.post('/api/social/seen/')
        self.add(self.noah, reply_to=top)
        self.assertEqual(self.new_comments(self.me), 2)
        self.unfriend(self.me)
        self.assertEqual(self.new_comments(self.me), 0)  # the workout is out of sight

    def test_an_answered_owner_has_one_new_comment(self):
        top = self.add(self.noah)['id']
        self.add(self.me, reply_to=top)
        self.assertEqual(self.new_comments(self.noah), 1)

    def test_the_previous_release_can_write_comments(self):
        """It names only the columns it knows."""
        with connection.cursor() as cursor:
            cursor.execute(
                'INSERT INTO workouts_workoutcomment (user_id, workout_id, text, client_id, created_at) '
                'VALUES (%s, %s, %s, %s, %s)',
                [self.me.id, self.workout.id, 'Old', uuid.uuid4().hex, timezone.now()],
            )
        [comment] = self.comments(self.noah)
        self.assertEqual((comment['text'], comment['parent_id'], comment['like_count']), ('Old', None, 0))


class CommentLikeTests(CommentTestCase):
    def seen(self, user):
        return [(c['like_count'], c['liked_by_me']) for c in self.comments(user)]

    def test_liking_and_taking_it_back_are_idempotent(self):
        comment = self.add(self.me)['id']
        for _ in range(2):
            res = self.like(self.ana, comment)
            self.assertEqual((res.status_code, res.data), (200, {'like_count': 1, 'liked_by_me': True}))
        self.assertEqual(self.like(self.noah, comment).data, {'like_count': 2, 'liked_by_me': True})
        self.assertEqual(self.seen(self.me), [(2, False)])
        self.assertEqual(self.seen(self.ana), [(2, True)])
        for _ in range(2):
            res = self.like(self.ana, comment, 'delete')
            self.assertEqual((res.status_code, res.data), (200, {'like_count': 1, 'liked_by_me': False}))

    def test_a_reply_can_be_liked(self):
        reply = self.add(self.ana, reply_to=self.add(self.me)['id'])['id']
        self.like(self.me, reply)
        self.assertEqual(self.seen(self.me), [(0, False), (1, True)])

    def test_not_ones_own_comment(self):
        comment = self.add(self.me)['id']
        for method in ('put', 'delete'):
            res = self.like(self.me, comment, method)
            self.assertContains(res, 'own_comment', status_code=400)
        self.assertEqual(CommentLike.objects.count(), 0)

    def test_needs_a_login(self):
        comment = self.add(self.me)['id']
        self.assertEqual(self.like(None, comment).status_code, 401)

    def test_what_one_cant_see_is_a_404(self):
        comment, hidden = self.add(self.me)['id'], self.add(self.ana)['id']
        under_hidden = self.add(self.noah, reply_to=hidden)['id']
        elsewhere = Workout.objects.create(user=self.noah, name='Other', total_volume=0)
        self.unfriend(self.ana)
        for method in ('put', 'delete'):
            answers = [
                self.like(self.stranger, comment, method), self.like(self.ana, comment, method),
                self.like(self.me, hidden, method), self.like(self.me, under_hidden, method),
                self.like(self.me, 999999, method), self.like(self.noah, comment, method, self.url_of(elsewhere)),
            ]
            self.assertEqual([a.status_code for a in answers], [404] * 6)
            self.assertEqual([a.data for a in answers], [answers[0].data] * 6)
        self.assertEqual(CommentLike.objects.count(), 0)

    def test_an_ex_friends_like_doesnt_count(self):
        comment = self.add(self.me)['id']
        self.like(self.ana, comment)
        self.like(self.noah, comment)
        self.unfriend(self.ana)
        self.assertEqual(self.seen(self.me), [(1, False)])
        self.assertEqual(self.like(self.noah, comment).data['like_count'], 1)
        FriendshipService.make_friends(self.ana, self.noah)
        self.assertEqual(self.seen(self.me), [(2, False)])

    def test_likes_are_no_news(self):
        comment = self.add(self.me)['id']
        self.like(self.noah, comment)
        self.assertEqual(self.new_comments(self.me), 0)


class CommentQueryTests(CommentTestCase):
    def queries(self, url):
        self.client.force_authenticate(self.me)
        with CaptureQueriesContext(connection) as captured:
            self.assertEqual(self.client.get(url).status_code, 200)
        return len(captured)

    def test_more_comments_and_likes_dont_take_more_queries(self):
        def one_more():
            top = self.add(self.me)['id']
            reply = self.add(self.ana, reply_to=top)['id']
            self.like(self.noah, top)
            self.like(self.noah, reply)

        one_more()
        before = [self.queries(url) for url in (self.url, '/api/feed/')]
        for _ in range(4):
            one_more()
        self.assertEqual([self.queries(url) for url in (self.url, '/api/feed/')], before)


class ReplyNotificationTests(PushTestCase):
    """Me owns the workout; everyone but the stranger is their friend. Each has a device of their own name."""

    def setUp(self):
        super().setUp()
        for user in (self.ging, self.noah, self.ana):
            self.register(user.username, user)

    def reply(self, user, to, status=201):
        body = {'text': 'so secret', 'client_id': str(uuid.uuid4()), 'reply_to': to['id']}
        return self.call('post', f'feed/workouts/{self.workout.id}/comments/', body, user, status)

    def told(self):
        """Who is told what now."""
        self.bodies()
        return sorted((name, message['body']) for name, message, _ in self.sent)

    def start(self, user):
        """A comment by `user` that everyone has already heard of."""
        comment = self.comment(user)
        self.bodies()
        self.later(minutes=11)
        return comment

    def test_a_reply_tells_the_answered_and_the_owner_once(self):
        top = self.start(self.ging)
        self.reply(self.noah, top)
        self.assertEqual(self.told(), [
            ('Ging', 'Noah replied to you'), ('phone', 'Noah commented on your Back Workout'),
        ])
        message = next(m for name, m, _ in self.sent if name == 'Ging')
        self.assertEqual(message['url'], f'/friends/workouts/{self.workout.id}')
        self.assertNotIn('secret', str(self.sent))
        self.assertEqual(self.told(), [])

    def test_an_answered_owner_is_told_once(self):
        top = self.start(self.me)
        self.reply(self.noah, top)
        self.assertEqual(self.told(), [('phone', 'Noah replied to you')])

    def test_a_reply_to_the_owner_and_a_plain_comment_in_one_are_comments(self):
        top = self.start(self.me)
        self.reply(self.noah, top)
        self.comment(self.ana)
        self.assertEqual(self.told(), [('phone', 'Noah and 1 other commented on your Back Workout')])

    def test_a_reply_to_a_reply_tells_only_the_answered_writer_and_the_owner(self):
        top = self.start(self.ging)
        reply = self.reply(self.noah, top)
        self.bodies()
        self.later(minutes=11)
        self.reply(self.ana, reply)
        self.assertEqual(self.told(), [
            ('Noah', 'Ana replied to you'), ('phone', 'Ana commented on your Back Workout'),
        ])

    def test_answering_oneself_tells_only_the_owner(self):
        top = self.start(self.ging)
        self.reply(self.ging, top)
        self.assertEqual(self.told(), [('phone', 'Ging commented on your Back Workout')])

    def test_nothing_to_someone_who_no_longer_sees_the_workout(self):
        top = self.start(self.ging)
        reply = self.reply(self.noah, top)
        self.bodies()
        self.later(minutes=11)
        self.reply(self.ana, reply)
        self.call('delete', f'friends/{self.noah.id}/', status=204)
        self.assertEqual(self.told(), [('phone', 'Ana commented on your Back Workout')])

    def test_the_comments_setting_covers_replies(self):
        self.call('put', 'push/settings/', {'comments': False}, self.ging)
        self.reply(self.noah, self.start(self.ging))
        self.assertEqual([name for name, _ in self.told()], ['phone'])

    def test_a_double_send_tells_once(self):
        top = self.start(self.ging)
        body = {'text': 'Hi', 'client_id': str(uuid.uuid4()), 'reply_to': top['id']}
        for status in (201, 200):
            self.call('post', f'feed/workouts/{self.workout.id}/comments/', body, self.noah, status)
        self.assertEqual(len(self.told()), 2)
        self.later(minutes=11)
        self.assertEqual(self.told(), [])

    def test_a_like_tells_nobody(self):
        top = self.start(self.ging)
        self.call('put', f'feed/workouts/{self.workout.id}/comments/{top["id"]}/like/', user=self.noah)
        self.assertEqual(self.told(), [])

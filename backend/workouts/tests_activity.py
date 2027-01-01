"""GET /api/social/activity/: what the sheet behind the bell lists."""
import uuid
from datetime import timedelta
from unittest.mock import ANY, patch

from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.test import APIClient

from .models import (
    Crew, CrewInvitation, FriendRequest, Friendship, Kudos, UserProfile, Workout, WorkoutComment, fallback_workout_day,
)
from .services import activity_service

URL = '/api/social/activity/'


class ActivityTests(TestCase):
    def setUp(self):
        self.now = timezone.now()
        self.me, self.maya, self.kim, self.noah, self.lee = (
            User.objects.create_user(name) for name in ('me', 'maya', 'kim', 'noah', 'lee')
        )
        for friend in (self.maya, self.kim, self.noah, self.lee):
            self.befriend(self.me, friend)
        self.mine = self.workout(self.me, 'Back Workout')
        self.client = APIClient()
        self.client.force_authenticate(self.me)

    def befriend(self, a, b):
        low, high = sorted((a, b), key=lambda u: u.id)
        Friendship.objects.create(user_low=low, user_high=high)

    def unfriend(self, a, b):
        low, high = sorted((a, b), key=lambda u: u.id)
        Friendship.objects.filter(user_low=low, user_high=high).delete()

    def workout(self, user, name='Workout'):
        return Workout.objects.create(user=user, name=name, date=self.now, workout_day=fallback_workout_day(self.now))

    def at(self, row, **ago):
        type(row).objects.filter(pk=row.pk).update(created_at=self.now - timedelta(**ago))
        return row

    def react(self, user, workout=None, kind='kudos', **ago):
        return self.at(Kudos.objects.create(user=user, workout=workout or self.mine, kind=kind), **ago)

    def comment(self, user, workout=None, text='Nice', to=None, **ago):
        return self.at(WorkoutComment.objects.create(
            user=user, workout=workout or self.mine, text=text, client_id=uuid.uuid4(),
            parent=to and (to.parent or to), reply_to_user=to and to.user,
        ), **ago)

    def seen(self, **ago):
        when = self.now - timedelta(**ago)
        UserProfile.objects.update_or_create(user=self.me, defaults={'social_seen_at': when})

    def get(self):
        response = self.client.get(URL)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def items(self):
        return self.get()['items']

    def assertUnseenIsBadge(self, expected):
        badge = self.client.get('/api/social/badge/').json()
        self.assertEqual(badge['new_kudos'] + badge['new_comments'], expected)
        self.assertEqual(self.get()['unseen'], expected)

    def public(self, user):
        return {'id': user.id, 'username': user.username}

    # --- kinds ---

    def test_nothing(self):
        self.assertEqual(self.get(), {'requests': [], 'invitations': [], 'items': [], 'unseen': 0, 'as_of': ANY})

    def test_needs_login(self):
        self.assertEqual(APIClient().get(URL).status_code, 401)

    def test_requests_newest_first_however_old(self):
        ann, bob = User.objects.create_user('ann'), User.objects.create_user('bob')
        old = self.at(FriendRequest.objects.create(from_user=ann, to_user=self.me), days=90)
        new = self.at(FriendRequest.objects.create(from_user=bob, to_user=self.me), days=1)
        FriendRequest.objects.create(from_user=self.me, to_user=User.objects.create_user('cat'))
        requests = self.get()['requests']
        self.assertEqual([(r['id'], r['from']) for r in requests], [(new.id, self.public(bob)), (old.id, self.public(ann))])
        self.assertEqual(set(requests[0]), {'id', 'from', 'created_at'})

    def test_invitations_as_the_crew_answer_gives_them(self):
        crew = Crew.objects.create(name='Early birds', started_on=self.mine.workout_day)
        for member in (self.maya, self.kim):
            CrewInvitation.objects.create(crew=crew, from_user=member, to_user=self.me)
        invitations = self.get()['invitations']
        self.assertEqual(len(invitations), 1)
        self.assertEqual(invitations[0]['crew'], {'id': crew.id, 'name': 'Early birds'})
        self.assertEqual(invitations, self.client.get('/api/crew/').json()['invitations'])

    def test_reactions_are_one_item_per_workout(self):
        other = self.workout(self.me, 'Leg Workout')
        self.react(self.lee, hours=5)
        self.react(self.maya, kind='fire', hours=4)
        self.react(self.kim, kind='strong', hours=3)
        self.react(self.noah, hours=1)
        self.react(self.maya, other, hours=2)
        first, second = self.items()
        self.assertEqual(first['kind'], 'reaction')
        self.assertEqual(first['workout'], {
            'id': self.mine.id, 'name': 'Back Workout', 'workout_day': self.mine.workout_day.isoformat(),
        })
        self.assertEqual(first['people'], [
            {'user': self.public(self.noah), 'kind': 'kudos'},
            {'user': self.public(self.kim), 'kind': 'strong'},
            {'user': self.public(self.maya), 'kind': 'fire'},
        ])
        self.assertEqual(first['count'], 4)
        self.assertTrue(first['new'])
        self.assertEqual(set(first), {'kind', 'workout', 'people', 'count', 'created_at', 'new'})
        self.assertEqual((second['workout']['id'], second['count']), (other.id, 1))

    def test_comment(self):
        row = self.comment(self.maya, text='x' * 150, hours=1)
        item, = self.items()
        self.assertEqual(item.pop('workout')['id'], self.mine.id)
        self.assertTrue(item.pop('created_at'))
        self.assertEqual(item, {
            'kind': 'comment', 'user': self.public(self.maya), 'text': 'x' * 100, 'comment_id': row.id, 'new': True,
        })

    def test_reply_on_a_friends_workout(self):
        theirs = self.workout(self.maya, 'Chest Workout')
        self.befriend(self.maya, self.kim)
        mine = self.comment(self.me, theirs, hours=3)
        reply = self.comment(self.kim, theirs, text='Same', to=mine, hours=2)
        self.comment(self.kim, theirs, text='not to me', hours=1)
        item, = self.items()
        self.assertEqual((item['kind'], item['comment_id'], item['on_own']), ('reply', reply.id, False))
        self.assertEqual(item['workout']['name'], 'Chest Workout')

    def test_reply_on_own_workout_is_listed_once(self):
        mine = self.comment(self.me, hours=3)
        self.comment(self.maya, to=mine, hours=2)
        item, = self.items()
        self.assertEqual((item['kind'], item['on_own']), ('reply', True))
        self.assertUnseenIsBadge(1)

    def test_answer_to_somebody_else_on_own_workout_is_a_comment(self):
        first = self.comment(self.maya, hours=3)
        self.comment(self.kim, to=first, hours=2)
        self.assertEqual([i['kind'] for i in self.items()], ['comment', 'comment'])

    # --- order and limits ---

    def test_kinds_are_mixed_newest_first(self):
        self.comment(self.maya, text='old', hours=5)
        self.react(self.kim, hours=4)
        self.comment(self.maya, to=self.comment(self.me, hours=9), hours=3)
        self.react(self.kim, self.workout(self.me), hours=2)
        self.comment(self.kim, hours=1)
        items = self.items()
        self.assertEqual([i['kind'] for i in items], ['comment', 'reaction', 'reply', 'reaction', 'comment'])
        self.assertEqual([i['created_at'] for i in items], sorted((i['created_at'] for i in items), reverse=True))

    def test_at_most_50_the_newest_of_all_kinds(self):
        for n in range(40):
            self.comment(self.maya, text=str(n), minutes=2 * n + 1)
            self.react(self.maya, self.workout(self.me), minutes=2 * n + 2)
        items = self.items()
        self.assertEqual(len(items), 50)
        self.assertEqual([i['kind'] for i in items], ['comment', 'reaction'] * 25)
        self.assertUnseenIsBadge(80)

    def test_last_30_days(self):
        self.comment(self.maya, text='in', days=30, hours=-1)
        self.comment(self.maya, text='out', days=30, hours=1)
        self.react(self.maya, self.workout(self.me, 'in'), days=30, hours=-1)
        self.react(self.maya, self.workout(self.me, 'out'), days=30, hours=1)
        items = self.items()
        self.assertEqual({i.get('text', i['workout']['name']) for i in items}, {'in'})
        self.assertEqual(len(items), 2)
        # The badge has no such limit, and both must say the same
        self.assertUnseenIsBadge(4)

    def test_a_recent_reaction_brings_the_older_ones_on_that_workout(self):
        self.react(self.maya, days=40)
        self.react(self.kim, days=1)
        item, = self.items()
        self.assertEqual((item['count'], len(item['people'])), (2, 2))

    # --- new ---

    def test_new_is_strictly_after_seen(self):
        self.seen(hours=2)
        self.comment(self.maya, text='before', hours=2, seconds=1)
        self.comment(self.maya, text='at', hours=2)
        self.comment(self.maya, text='after', hours=2, seconds=-1)
        self.react(self.maya, hours=3)
        self.react(self.kim, self.workout(self.me, 'fresh'), hours=1)
        new = {i.get('text', i['workout']['name']): i['new'] for i in self.items()}
        self.assertEqual(new, {'before': False, 'at': False, 'after': True, 'Back Workout': False, 'fresh': True})
        self.assertUnseenIsBadge(2)

    def test_one_new_reaction_makes_the_item_new(self):
        self.seen(hours=2)
        self.react(self.maya, hours=3)
        self.react(self.kim, hours=1)
        self.assertTrue(self.items()[0]['new'])
        self.assertUnseenIsBadge(1)

    def test_reading_clears_nothing_and_seen_clears_news_only(self):
        FriendRequest.objects.create(from_user=User.objects.create_user('ann'), to_user=self.me)
        self.react(self.maya, hours=1)
        self.comment(self.kim, hours=1)
        self.get()
        self.assertUnseenIsBadge(2)
        self.assertEqual(self.client.post('/api/social/seen/').status_code, 204)
        self.assertUnseenIsBadge(0)
        answer = self.get()
        self.assertEqual(len(answer['requests']), 1)
        self.assertEqual([i['new'] for i in answer['items']], [False, False])

    # --- privacy ---

    def see(self, up_to, status=204):
        response = self.client.post('/api/social/seen/', {'up_to': up_to}, format='json')
        self.assertEqual(response.status_code, status)

    def seen_at(self):
        return UserProfile.objects.get(user=self.me).social_seen_at

    def test_news_after_the_list_was_made_is_not_seen(self):
        self.react(self.maya, hours=1)
        as_of = self.get()['as_of']
        Kudos.objects.create(user=self.kim, workout=self.mine)
        self.see(as_of)
        self.assertEqual(self.seen_at(), parse_datetime(as_of))
        self.assertUnseenIsBadge(1)

    def test_as_of_is_from_before_the_queries(self):
        reactions = activity_service._reactions

        def one_comes_in_after(*args):
            rows = reactions(*args)
            Kudos.objects.create(user=self.kim, workout=self.mine)
            return rows

        with patch.object(activity_service, '_reactions', one_comes_in_after):
            as_of = self.get()['as_of']
        self.see(as_of)
        self.assertUnseenIsBadge(1)

    def test_seen_never_moves_back(self):
        self.seen(hours=1)
        self.see((self.now - timedelta(hours=2)).isoformat())
        self.assertEqual(self.seen_at(), self.now - timedelta(hours=1))

    def test_seen_is_never_in_the_future(self):
        self.see((self.now + timedelta(days=2)).isoformat())
        self.assertLessEqual(self.seen_at(), timezone.now())

    def test_seen_with_an_invalid_time(self):
        self.seen(hours=1)
        for up_to in ('yesterday', '2026-13-45T00:00:00Z', '', None, 5, ['x']):
            with self.subTest(up_to=up_to):
                self.see(up_to, status=400)
        self.assertEqual(self.seen_at(), self.now - timedelta(hours=1))

    def test_own_actions_never(self):
        theirs = self.workout(self.maya)
        self.react(self.me, theirs, hours=3)
        own = self.comment(self.me, hours=2)
        self.comment(self.me, to=own, hours=1)
        self.assertEqual(self.items(), [])
        self.assertUnseenIsBadge(0)

    def test_others_news_never(self):
        theirs = self.workout(self.maya)
        self.befriend(self.maya, self.kim)
        self.react(self.kim, theirs, hours=2)
        self.comment(self.maya, theirs, to=self.comment(self.kim, theirs, hours=2), hours=1)
        self.assertEqual(self.items(), [])

    def test_ex_friends_never(self):
        self.react(self.maya, hours=3)
        self.react(self.kim, hours=4)
        self.comment(self.maya, hours=2)
        self.comment(self.maya, to=self.comment(self.me, hours=5), hours=1)
        self.unfriend(self.me, self.maya)
        item, = self.items()
        self.assertEqual(([p['user']['username'] for p in item['people']], item['count']), (['kim'], 1))
        self.assertUnseenIsBadge(1)

    def test_answers_under_an_ex_friends_comment_are_hidden(self):
        self.comment(self.kim, to=self.comment(self.maya, hours=3), hours=2)
        self.unfriend(self.me, self.maya)
        self.assertEqual(self.items(), [])
        self.assertUnseenIsBadge(0)

    def test_reply_on_a_workout_no_longer_visible(self):
        theirs = self.workout(self.maya)
        self.befriend(self.maya, self.kim)
        self.comment(self.kim, theirs, to=self.comment(self.me, theirs, hours=3), hours=2)
        self.assertEqual(len(self.items()), 1)
        self.unfriend(self.me, self.maya)
        self.assertEqual(self.items(), [])
        self.assertUnseenIsBadge(0)

    def test_reply_by_an_ex_friend_of_the_owner(self):
        theirs = self.workout(self.maya)
        self.befriend(self.maya, self.kim)
        self.comment(self.kim, theirs, to=self.comment(self.me, theirs, hours=3), hours=2)
        self.unfriend(self.maya, self.kim)
        self.assertEqual(self.items(), [])

    # --- cost ---

    def queries(self):
        with CaptureQueriesContext(connection) as queries:
            self.get()
        return len(queries)

    def test_constant_number_of_queries(self):
        def more(n):
            stranger = User.objects.create_user(f'stranger{n}')
            FriendRequest.objects.create(from_user=stranger, to_user=self.me)
            workout = self.workout(self.me)
            crew = Crew.objects.create(name=f'c{n}', started_on=workout.workout_day)
            CrewInvitation.objects.create(crew=crew, from_user=self.maya, to_user=self.me)
            for friend in (self.maya, self.kim, self.noah, self.lee):
                self.react(friend, workout, hours=n + 1)
                self.comment(friend, workout, hours=n + 1)

        more(0)
        few = self.queries()
        for n in range(1, 8):
            more(n)
        self.assertEqual(self.queries(), few)
        self.assertLessEqual(few, 8)

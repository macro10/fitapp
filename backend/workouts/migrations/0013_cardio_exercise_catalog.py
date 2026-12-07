"""
Cardio exercise catalog (cardio spec, ticket 03).

- Adds the built-in cardio exercises the seed data lacks (skips a name a built-in exercise
  already has, case-insensitively, so it is safe on the seeded prod DB, the empty test DB and a
  re-run; users' custom exercises are not considered).
- Burpees and Jumping Jacks: matched case-insensitively among built-ins.
- Burpees and Jumping Jacks are counted in reps, so they become Strength (no-op if absent).
"""
from functools import reduce
from operator import or_

from django.db import migrations
from django.db.models import Q

CARDIO_EXERCISES = ['Running', 'Walking', 'Cycling', 'Swimming']
REP_COUNTED = ['Burpees', 'Jumping Jacks']


def add_cardio_catalog(apps, schema_editor):
    Exercise = apps.get_model('workouts', 'Exercise')
    for name in CARDIO_EXERCISES:
        if not Exercise.objects.filter(name__iexact=name, is_custom=False).exists():
            Exercise.objects.create(
                name=name,
                muscle_group='legs',
                category='cardio',
                is_custom=False,
                level='beginner',
            )
    rep_counted = reduce(or_, (Q(name__iexact=name) for name in REP_COUNTED))
    Exercise.objects.filter(rep_counted, is_custom=False).update(category='strength')


class Migration(migrations.Migration):

    dependencies = [
        ('workouts', '0012_performedexercise_cardio_fields'),
    ]

    # Reverse is a no-op: the added exercises may already be referenced by logged workouts.
    operations = [
        migrations.RunPython(add_cardio_catalog, migrations.RunPython.noop),
    ]

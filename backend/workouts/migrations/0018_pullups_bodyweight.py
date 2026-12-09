"""
Bodyweight Exercises (bodyweight spec, ticket 02): flag catalog exercises with their Body Weight Share.

Only "Pullups" (100%) for now; the reviewed full table is ticket 03. Matches built-in (non-custom,
non-cardio) exercises by exact name; a missing name is skipped (logged), not an error. Reverse nulls them.
"""
import logging

from django.db import migrations

logger = logging.getLogger(__name__)

SHARES = {
    'Pullups': 100,
}


def set_shares(apps, schema_editor, shares=SHARES):
    Exercise = apps.get_model('workouts', 'Exercise')
    for name, share in shares.items():
        updated = (Exercise.objects.filter(name=name, is_custom=False)
                   .exclude(category='cardio').update(body_weight_share=share))
        if not updated:
            logger.info('bodyweight share: no catalog exercise named %r, skipped', name)


def clear_shares(apps, schema_editor, shares=SHARES):
    Exercise = apps.get_model('workouts', 'Exercise')
    Exercise.objects.filter(name__in=list(shares), is_custom=False).update(body_weight_share=None)


class Migration(migrations.Migration):

    dependencies = [
        ('workouts', '0017_bodyweight_share_and_used'),
    ]

    operations = [
        migrations.RunPython(set_shares, clear_shares),
    ]

from zoneinfo import ZoneInfo

from django.db import migrations, models

NEW_YORK = ZoneInfo('America/New_York')
BATCH = 500


def backfill(apps, schema_editor):
    """Existing workouts get the day Home showed them on: their timestamp in New York (ADR 0005)."""
    Workout = apps.get_model('workouts', 'Workout')
    batch = []
    for workout in Workout.objects.only('id', 'date').iterator(chunk_size=BATCH):
        workout.workout_day = workout.date.astimezone(NEW_YORK).date()
        batch.append(workout)
        if len(batch) == BATCH:
            Workout.objects.bulk_update(batch, ['workout_day'])
            batch = []
    Workout.objects.bulk_update(batch, ['workout_day'])


class Migration(migrations.Migration):
    dependencies = [
        ('workouts', '0023_userprofile_social_seen_at'),
    ]

    operations = [
        migrations.AddField('workout', 'workout_day', models.DateField(null=True)),
        migrations.RunPython(backfill, migrations.RunPython.noop),
        migrations.AlterField('workout', 'workout_day', models.DateField()),
    ]

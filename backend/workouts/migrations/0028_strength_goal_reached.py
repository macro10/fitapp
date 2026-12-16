import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models
from django.db.models import F
from django.db.models.functions import Now


def backfill(apps, schema_editor):
    """Existing rows: a workout was saved about when it was done, a goal counts from its creation."""
    apps.get_model("workouts", "Workout").objects.update(saved_at=F("date"))
    apps.get_model("workouts", "StrengthGoal").objects.update(counts_from=F("created_at"))


class Migration(migrations.Migration):

    dependencies = [
        ("workouts", "0027_break"),
    ]

    operations = [
        migrations.AddField(
            model_name="workout",
            name="saved_at",
            # db_default: the previous release keeps saving workouts while a deploy (or after a rollback) runs it
            field=models.DateTimeField(auto_now_add=True, db_default=Now()),
        ),
        migrations.AddField(
            model_name="strengthgoal",
            name="counts_from",
            field=models.DateTimeField(db_default=Now(), default=django.utils.timezone.now),
        ),
        migrations.AddField(
            model_name="strengthgoal",
            name="reached_on",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="strengthgoal",
            name="reached_workout",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="+",
                to="workouts.workout",
            ),
        ),
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]

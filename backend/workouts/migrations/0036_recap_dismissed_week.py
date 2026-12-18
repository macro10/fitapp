from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("workouts", "0035_exercise_note"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="recap_dismissed_week",
            field=models.DateField(blank=True, null=True),
        ),
    ]

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('workouts', '0020_friendship_friend_request'),
    ]

    operations = [
        migrations.AddField(
            model_name='userprofile',
            name='invite_token',
            field=models.CharField(blank=True, max_length=64, null=True, unique=True),
        ),
    ]

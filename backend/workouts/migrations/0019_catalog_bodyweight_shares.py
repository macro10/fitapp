"""
Bodyweight Exercises (bodyweight spec, ticket 03): every catalog Bodyweight Exercise gets its Body Weight Share.

Table = the spec's reviewed "Catalog mapping" (Pullups is set by 0018 and left to it, so reversing this
migration keeps it). Matches built-in (non-custom, non-cardio) exercises by exact name; a missing name is
skipped (logged). Idempotent. Reverse nulls these names. Excluded exercises (Plank, Band Assisted Pull-Up,
...) are not listed and stay plain strength.
"""
import logging

from django.db import migrations

logger = logging.getLogger(__name__)

SHARES = {
    'Chin-Up': 100,
    'V-Bar Pullup': 100,
    'Wide-Grip Rear Pull-Up': 100,
    'Mixed Grip Chin': 100,
    'Side To Side Chins': 100,
    'Gironda Sternum Chins': 100,
    'One Arm Chin-Up': 100,
    'Rocky Pull-Ups/Pulldowns': 100,
    'Weighted Pull Ups': 100,
    'Muscle Up': 100,
    'Kipping Muscle Up': 100,
    'Gorilla Chin/Crunch': 100,
    'Parallel Bar Dip': 100,
    'Dips - Chest Version': 100,
    'Dips - Triceps Version': 100,
    'Ring Dips': 100,
    'Handstand Push-Ups': 100,
    'Bench Dips': 70,
    'Weighted Bench Dip': 70,
    'Bodyweight Squat': 90,
    'Bodyweight Walking Lunge': 90,
    'Suspended Split Squat': 90,
    'Single-Leg High Box Squat': 90,
    'Weighted Squat': 90,
    'Natural Glute Ham Raise': 70,
    'Pushups': 70,
    'Push-Up Wide': 70,
    'Push-Ups - Close Triceps Position': 70,
    'Pushups (Close and Wide Hand Positions)': 70,
    'Clock Push-Up': 70,
    'Single-Arm Push-Up': 70,
    'Suspended Push-Up': 70,
    'Close-Grip Push-Up off of a Dumbbell': 70,
    'Decline Push-Up': 70,
    'Push-Ups With Feet Elevated': 70,
    'Body-Up': 60,
    'Inverted Row': 60,
    'Inverted Row with Straps': 60,
    'Bodyweight Mid Row': 60,
    'Incline Push-Up': 50,
    'Incline Push-Up Medium': 50,
    'Incline Push-Up Wide': 50,
    'Incline Push-Up Close-Grip': 50,
    'Incline Push-Up Reverse Grip': 50,
    'Sit-Up': 50,
    '3/4 Sit-Up': 50,
    'Janda Sit-Up': 50,
    'Frog Sit-Ups': 50,
    'Jackknife Sit-Up': 50,
    'Hyperextensions (Back Extensions)': 50,
    'Hyperextensions With No Hyperextension Bench': 50,
    'Hanging Leg Raise': 40,
    'Hanging Pike': 40,
    'Flat Bench Lying Leg Raise': 40,
    'Butt Lift (Bridge)': 40,
    'Single Leg Glute Bridge': 40,
    'Crunches': 30,
    'Crunch - Hands Overhead': 30,
    'Crunch - Legs On Exercise Ball': 30,
    'Cross-Body Crunch': 30,
    'Decline Crunch': 30,
    'Decline Oblique Crunch': 30,
    'Oblique Crunches': 30,
    'Oblique Crunches - On The Floor': 30,
    'Tuck Crunch': 30,
    'Weighted Crunches': 30,
    'Air Bike': 30,
    'Elbow to Knee': 30,
    'Leg Pull-In': 30,
    'Flat Bench Leg Pull-In': 30,
    'Seated Flat Bench Leg Pull-In': 30,
    'Reverse Crunch': 30,
    'Decline Reverse Crunch': 30,
    'Bent-Knee Hip Raise': 30,
    'Suspended Reverse Crunch': 30,
    'Russian Twist': 30,
}


def set_shares(apps, schema_editor):
    Exercise = apps.get_model('workouts', 'Exercise')
    for name, share in SHARES.items():
        updated = (Exercise.objects.filter(name=name, is_custom=False)
                   .exclude(category='cardio').update(body_weight_share=share))
        if not updated:
            logger.info('bodyweight share: no catalog exercise named %r, skipped', name)


def clear_shares(apps, schema_editor):
    Exercise = apps.get_model('workouts', 'Exercise')
    Exercise.objects.filter(name__in=list(SHARES), is_custom=False).update(body_weight_share=None)


class Migration(migrations.Migration):

    dependencies = [
        ('workouts', '0018_pullups_bodyweight'),
    ]

    operations = [
        migrations.RunPython(set_shares, clear_shares),
    ]

from django.db import IntegrityError, transaction

from ..models import BodyWeightEntry


class BodyWeightService:
    @staticmethod
    def get_user_entries(user):
        """The user's Body Weight Entries, newest first."""
        return BodyWeightEntry.objects.filter(user=user).order_by('-date')

    @staticmethod
    def save_entry(user, date, weight, weight_unit, attempts=3):
        """
        Create the user's entry for `date`, or replace the one already there (one per day).
        Returns (entry, created). A concurrent create of the same day is retried as a replace.
        """
        for attempt in range(attempts):
            try:
                with transaction.atomic():
                    return BodyWeightEntry.objects.update_or_create(
                        user=user, date=date, defaults={'weight': weight, 'weight_unit': weight_unit},
                    )
            except IntegrityError:
                if attempt == attempts - 1:
                    raise

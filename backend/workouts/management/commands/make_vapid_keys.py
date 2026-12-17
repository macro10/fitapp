from django.core.management.base import BaseCommand

from workouts.services.push_client import make_keys


class Command(BaseCommand):
    help = 'Prints a new key pair for notifications, to set on the server. It is not stored anywhere.'
    requires_system_checks = []

    def handle(self, *args, **options):
        public_key, private_key = make_keys()
        self.stdout.write(f'VAPID_PUBLIC_KEY={public_key}')
        self.stdout.write(f'VAPID_PRIVATE_KEY={private_key}')
        self.stdout.write('Set VAPID_SUBJECT too: mailto:<your address> or the https:// address of the site.')
        self.stdout.write('Keep the private key secret. New keys end notifications on every device that has them on.')

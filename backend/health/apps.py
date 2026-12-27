from django.apps import AppConfig


class HealthConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'health'
    verbose_name = 'Health signals'

    def ready(self):
        from django.core.signals import got_request_exception

        from .middleware import record_exception

        got_request_exception.connect(record_exception, dispatch_uid='health-signals')

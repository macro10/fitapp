"""Health signals: small, private observability (errors, screen views, request timing).

Privacy rules (hard): routes are patterns, never raw URLs; no bodies, query strings, headers,
tokens, weights, workout names, typed text or IP addresses are ever stored.
"""
from django.conf import settings
from django.db import models


class ErrorGroup(models.Model):
    """Identical errors grouped by fingerprint; only the latest occurrence's details are kept."""
    FRONTEND, BACKEND = 'frontend', 'backend'
    SOURCES = [(FRONTEND, 'Frontend'), (BACKEND, 'Backend')]

    fingerprint = models.CharField(max_length=64, unique=True)
    source = models.CharField(max_length=8, choices=SOURCES)
    kind = models.CharField(max_length=12, blank=True, default='')
    message = models.CharField(max_length=300)
    stack = models.TextField(blank=True, default='')
    route = models.CharField(max_length=120, blank=True, default='')
    release = models.CharField(max_length=12, blank=True, default='')
    count = models.PositiveIntegerField(default=1)
    first_seen = models.DateTimeField()
    last_seen = models.DateTimeField(db_index=True)
    last_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    last_status = models.PositiveSmallIntegerField(null=True, blank=True)
    last_user_agent = models.CharField(max_length=40, blank=True, default='')

    class Meta:
        ordering = ['-last_seen']

    def __str__(self):
        return f'{self.source}: {self.message[:60]}'


class ScreenDay(models.Model):
    """Screen views of one user on one (New York) day, per frontend route pattern."""
    date = models.DateField()
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='+')
    route = models.CharField(max_length=80)
    views = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['date', 'user', 'route'], name='health_screenday_unique'),
        ]

    def __str__(self):
        return f'{self.date} {self.route}'


class RouteDay(models.Model):
    """API requests of one (New York) day, per method and backend route name or pattern."""
    date = models.DateField()
    method = models.CharField(max_length=8)
    route = models.CharField(max_length=120)
    count = models.PositiveIntegerField(default=0)
    total_ms = models.BigIntegerField(default=0)
    max_ms = models.PositiveIntegerField(default=0)
    slow_count = models.PositiveIntegerField(default=0)   # >= 500 ms
    error_count = models.PositiveIntegerField(default=0)  # 5xx

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['date', 'method', 'route'], name='health_routeday_unique'),
        ]

    def __str__(self):
        return f'{self.date} {self.method} {self.route}'

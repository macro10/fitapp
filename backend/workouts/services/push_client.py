"""The push services of the browsers: the server's keys (VAPID), which addresses are theirs, and the one call to them."""
import base64
import json
import logging
import re
from functools import lru_cache

from django.conf import settings

# pywebpush, requests and cryptography are imported where they are used: without keys the server never loads them here
logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 5
SENT, GONE, FAILED = 'sent', 'gone', 'failed'

_HOSTS = {'fcm.googleapis.com', 'updates.push.services.mozilla.com'}
_HOSTS_BELOW = ('.push.apple.com', '.notify.windows.com')
# The host ends at the first slash: no port, user info or backslash fits in it
_ENDPOINT = re.compile(r'https://((?:[a-z0-9-]+\.)+[a-z]+)/[!-\[\]-~]*')


def is_push_service(endpoint):
    """Only these are ever called, so that an endpoint can't point the server at anything else."""
    match = _ENDPOINT.fullmatch(endpoint)
    return match is not None and (match[1] in _HOSTS or match[1].endswith(_HOSTS_BELOW))


def decode_key(text, length):
    """The bytes of a base64url key (with or without padding). Raises ValueError unless there are `length`."""
    text = text.rstrip('=')
    if not re.fullmatch('[A-Za-z0-9_-]+', text):
        raise ValueError('not base64url')
    raw = base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))
    if len(raw) != length:
        raise ValueError('wrong length')
    return raw


def encode_key(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()


def is_public_key(text):
    """A point on the curve, as browsers give it (65 bytes)."""
    from cryptography.hazmat.primitives.asymmetric import ec
    try:
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), decode_key(text, 65))
    except ValueError:
        return False
    return True


def make_keys():
    """A new (public, private) pair."""
    from cryptography.hazmat.primitives.asymmetric import ec
    private = ec.generate_private_key(ec.SECP256R1())
    return _public_key_of(private), encode_key(private.private_numbers().private_value.to_bytes(32, 'big'))


def _public_key_of(private):
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    return encode_key(private.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))


@lru_cache(maxsize=1)
def _usable(public_key, private_key, subject):
    if not (public_key and private_key and re.match(r'mailto:[^\s@]+@|https://\w', subject)):
        return False
    from cryptography.hazmat.primitives.asymmetric import ec
    try:
        private = ec.derive_private_key(int.from_bytes(decode_key(private_key, 32), 'big'), ec.SECP256R1())
        usable = decode_key(public_key, 65) == decode_key(_public_key_of(private), 65)
    except ValueError:
        usable = False
    if not usable:
        logger.warning('Notifications are off: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not a pair')
    return usable


def public_key():
    """The server's public key, or None when its keys are missing or unusable: then notifications are off everywhere."""
    usable = _usable(settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY, settings.VAPID_SUBJECT)
    return settings.VAPID_PUBLIC_KEY.rstrip('=') if usable else None


def post_push(device, message, ttl):
    """
    Hands `message` (a dict) to the device's push service, which keeps it for `ttl` seconds while the device is off.
    Answers SENT, GONE (the device will never get one again) or FAILED; never raises. The log never has the endpoint.
    """
    if not is_push_service(device.endpoint):
        return GONE
    import requests
    from py_vapid import Vapid
    from pywebpush import WebPushException, webpush
    try:
        with requests.Session() as session:
            session.max_redirects = 0  # a redirect raises, and is not followed
            webpush(
                {'endpoint': device.endpoint, 'keys': {'p256dh': device.p256dh, 'auth': device.auth}},
                json.dumps(message, ensure_ascii=False),
                vapid_private_key=Vapid.from_raw(settings.VAPID_PRIVATE_KEY.encode()),
                vapid_claims={'sub': settings.VAPID_SUBJECT},
                timeout=TIMEOUT_SECONDS, ttl=ttl, requests_session=session,
            )
        return SENT
    except WebPushException as e:
        status = e.response.status_code if e.response is not None else None
        if status in (404, 410):
            return GONE
        logger.warning('A push service answered %s', status)
    except Exception as e:
        logger.warning('A push failed: %s', type(e).__name__)
    return FAILED

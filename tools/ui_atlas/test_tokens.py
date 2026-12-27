"""The atlas must never load a state with an expired access token (console 401s on every state)."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from atlas import FreshTokens  # noqa: E402


def make(now):
    calls = []

    def login(base, user):
        calls.append(user)
        return {"access": f"{user}-{len(calls)}", "refresh": "r"}

    return FreshTokens("http://x", {"atlas"}, login=login, clock=lambda: now[0]), calls


def test_logs_in_once_while_the_token_is_young():
    now = [1000.0]
    tokens, calls = make(now)
    now[0] += FreshTokens.MAX_AGE
    assert tokens["atlas"]["access"] == "atlas-1"
    assert calls == ["atlas"]


def test_logs_in_again_before_the_access_token_can_expire():
    now = [1000.0]
    tokens, calls = make(now)
    now[0] += FreshTokens.MAX_AGE + 1
    assert tokens["atlas"]["access"] == "atlas-2"
    assert FreshTokens.MAX_AGE < 300  # the access token lifetime
    assert calls == ["atlas", "atlas"]

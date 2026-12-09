"""Offline tests for sign-in: the backend checks Supabase access tokens without calling Supabase.

The tests make their own key pair and sign tokens with it, as Supabase does, and give the
backend the matching public key in place of the JWKS download.
"""

import dataclasses
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

import app.auth as auth
from app.main import app

SUPABASE_URL = "https://example-project.supabase.co"
ISSUER = f"{SUPABASE_URL}/auth/v1"
USER_ID = "8c0f5b8e-1d2a-4c5e-9f00-123456789abc"
PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())


class FakePublicKeys:
    """Stands in for PyJWKClient: always returns the test key pair's public key."""

    def get_signing_key_from_jwt(self, token):
        return jwt.PyJWK.from_dict(
            {**jwt.algorithms.ECAlgorithm.to_jwk(PRIVATE_KEY.public_key(), as_dict=True), "alg": "ES256"}
        )


@pytest.fixture(autouse=True)
def supabase_configured(monkeypatch):
    configured = dataclasses.replace(auth.settings, supabase_url=SUPABASE_URL, supabase_jwt_secret=None)
    monkeypatch.setattr(auth, "settings", configured)
    monkeypatch.setattr(auth, "_jwks_client", FakePublicKeys())


def make_token(key=PRIVATE_KEY, algorithm="ES256", **changes) -> str:
    claims = {
        "sub": USER_ID,
        "aud": "authenticated",
        "iss": ISSUER,
        "exp": int(time.time()) + 3600,
        "email": "student@example.com",
        "user_metadata": {"full_name": "Test Student"},
        **changes,
    }
    return jwt.encode(claims, key, algorithm=algorithm)


def get_me(token: str | None):
    client = TestClient(app)  # without "with": no startup code, so no database is needed
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.get("/me", headers=headers)


def test_valid_token_tells_the_backend_who_the_user_is():
    response = get_me(make_token())
    assert response.status_code == 200
    assert response.json() == {"id": USER_ID, "email": "student@example.com", "name": "Test Student"}


def test_no_token_is_a_guest_and_me_needs_sign_in():
    response = get_me(None)
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_expired_token_is_rejected():
    response = get_me(make_token(exp=int(time.time()) - 3600))
    assert response.status_code == 401
    assert "expired" in response.json()["detail"]


@pytest.mark.parametrize(
    "changes",
    [
        {"aud": "anon"},  # the public anon key, not a signed-in user
        {"iss": "https://other-project.supabase.co/auth/v1"},  # a different Supabase project
    ],
)
def test_token_for_someone_else_is_rejected(changes):
    assert get_me(make_token(**changes)).status_code == 401


def test_token_signed_with_another_key_is_rejected():
    other_key = ec.generate_private_key(ec.SECP256R1())
    assert get_me(make_token(key=other_key)).status_code == 401


def test_hs256_token_is_rejected_when_no_secret_is_set():
    assert get_me(make_token(key="any-secret-at-all-32-bytes-long!!", algorithm="HS256")).status_code == 401


def test_hs256_token_is_accepted_with_the_legacy_secret(monkeypatch):
    secret = "legacy-project-jwt-secret-of-32-bytes+"
    monkeypatch.setattr(auth, "settings", dataclasses.replace(auth.settings, supabase_jwt_secret=secret))
    response = get_me(make_token(key=secret, algorithm="HS256"))
    assert response.status_code == 200
    assert response.json()["id"] == USER_ID


def test_garbage_token_is_rejected():
    assert get_me("not-a-jwt").status_code == 401


def test_token_without_supabase_configured_is_503(monkeypatch):
    monkeypatch.setattr(auth, "settings", dataclasses.replace(auth.settings, supabase_url=None))
    assert get_me(make_token()).status_code == 503

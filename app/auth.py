"""Who sent a request: checks the Supabase access token that the web app sends.

The web app signs students in with Google through Supabase. Supabase then gives the browser
an access token (a JWT). The web app sends it with every API call in the header
    Authorization: Bearer <access token>
and this module checks it here, without a call to Supabase for each request:

- New Supabase projects sign tokens with a private key (ES256 or RS256). We check them with
  the public keys from SUPABASE_URL/auth/v1/.well-known/jwks.json, kept in memory.
- Older projects sign with a shared secret (HS256). Set SUPABASE_JWT_SECRET for those.

A request without a token is a guest. A request with a bad or expired token gets 401, so
the web app knows to sign in again instead of quietly acting as a guest.
"""

import logging
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import settings

logger = logging.getLogger("solvefirst.auth")

# Supabase puts this audience in the tokens of signed-in users.
AUDIENCE = "authenticated"
# Algorithms checked with the project's public keys. HS256 is allowed only with the secret,
# so a token can never choose to be checked with a weaker method than the project uses.
PUBLIC_KEY_ALGORITHMS = ("ES256", "RS256")

# auto_error=False: no header means "guest", not an automatic 403.
bearer_scheme = HTTPBearer(auto_error=False, description="Supabase access token of a signed-in user")

_jwks_client: jwt.PyJWKClient | None = None


@dataclass(frozen=True)
class CurrentUser:
    id: str  # Supabase user id (a UUID). Stays the same for the user's whole life.
    email: str | None
    name: str | None


def _issuer() -> str:
    return f"{settings.supabase_url}/auth/v1"


def _public_keys() -> jwt.PyJWKClient:
    """The project's public keys, fetched once and refreshed when an unknown key id shows up."""
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = jwt.PyJWKClient(
            f"{_issuer()}/.well-known/jwks.json", cache_keys=True, lifespan=600, timeout=10
        )
    return _jwks_client


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status_code=401, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def verify_access_token(token: str) -> CurrentUser:
    """Check a Supabase access token and return its user, or raise 401 / 503."""
    if settings.supabase_url is None:
        raise HTTPException(status_code=503, detail="Sign-in is not set up on this server.")

    try:
        algorithm = jwt.get_unverified_header(token).get("alg")
        if algorithm in PUBLIC_KEY_ALGORITHMS:
            key = _public_keys().get_signing_key_from_jwt(token).key
        elif algorithm == "HS256" and settings.supabase_jwt_secret:
            key = settings.supabase_jwt_secret
        else:
            raise _unauthorized("Your sign-in is not valid. Sign in again.")

        claims = jwt.decode(
            token,
            key,
            algorithms=[algorithm],
            audience=AUDIENCE,
            issuer=_issuer(),
            options={"require": ["exp", "sub", "aud", "iss"]},
            leeway=10,  # small clock differences between Supabase and this server
        )
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Your sign-in has expired. Sign in again.")
    except jwt.PyJWKClientConnectionError:
        logger.error("Could not fetch the Supabase signing keys.")
        raise HTTPException(status_code=503, detail="Sign-in can't be checked right now. Try again soon.")
    except jwt.PyJWTError as error:
        # Log only the error type: the message can contain parts of the token.
        logger.info("Rejected an access token (%s).", type(error).__name__)
        raise _unauthorized("Your sign-in is not valid. Sign in again.")

    metadata = claims.get("user_metadata") or {}
    return CurrentUser(
        id=claims["sub"],
        email=claims.get("email") or None,
        name=metadata.get("full_name") or metadata.get("name") or None,
    )


# Plain `def` (not `async def`): the first token makes a network call for the public keys,
# and FastAPI runs plain `def` dependencies in a thread pool.


def optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser | None:
    """FastAPI dependency: the signed-in user, or None for a guest. A bad token is 401."""
    if credentials is None:
        return None
    return verify_access_token(credentials.credentials)


def require_user(user: CurrentUser | None = Depends(optional_user)) -> CurrentUser:
    """FastAPI dependency for endpoints that only signed-in users may call."""
    if user is None:
        raise _unauthorized("Sign in to use this.")
    return user

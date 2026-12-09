"""JWT authentication for the dashboard.

Users live in the ``users`` table and their passwords are stored as salted
PBKDF2-SHA256 hashes. When the table is first created it is seeded with the
account from ``ADMIN_USERNAME`` / ``ADMIN_PASSWORD``, falling back to the demo
account documented in the README:

    ADMIN_USERNAME=admin
    ADMIN_PASSWORD=admin123

``POST /api/login`` returns an HS256-signed JWT. The browser keeps the token in
an httpOnly cookie set by the same response, while API clients can send it as
``Authorization: Bearer <token>``. The signing key is ``SECRET_KEY`` when set,
otherwise a random key is generated once and kept in ``.secret_key`` so tokens
survive restarts.
"""

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional

import jwt
from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User

BASE_DIR = Path(__file__).resolve().parent.parent
KEY_FILE = BASE_DIR / ".secret_key"

SESSION_COOKIE = "eduadmin_session"
SESSION_MAX_AGE = 8 * 60 * 60  # 8 hours

JWT_ALGORITHM = "HS256"


@lru_cache(maxsize=1)
def _secret_key() -> bytes:
    env_key = os.getenv("SECRET_KEY")
    if env_key:
        return env_key.encode("utf-8")
    if KEY_FILE.exists():
        return bytes.fromhex(KEY_FILE.read_text(encoding="utf-8").strip())
    key = secrets.token_bytes(32)
    KEY_FILE.write_text(key.hex(), encoding="utf-8")
    return key


# Salted PBKDF2-SHA256: cheap to verify, far too slow to brute force a leaked
# users table. The format is self-describing so the cost can be raised later.
_HASH_ALGORITHM = "pbkdf2_sha256"
_HASH_ITERATIONS = 200_000
_HASH_SALT_BYTES = 16


def hash_password(password: str) -> str:
    """Return a salted PBKDF2 hash suitable for storing in ``users``."""
    salt = secrets.token_bytes(_HASH_SALT_BYTES)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, _HASH_ITERATIONS
    )
    return f"{_HASH_ALGORITHM}${_HASH_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Check a plain password against a hash produced by ``hash_password``."""
    try:
        algorithm, iterations, salt_hex, digest_hex = stored_hash.split("$")
        if algorithm != _HASH_ALGORITHM:
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
        cost = int(iterations)
    except (ValueError, AttributeError):
        return False
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, cost)
    return hmac.compare_digest(digest, expected)


@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    """Hash of a throwaway password, used to keep unknown users slow to probe."""
    return hash_password(secrets.token_hex(16))


def default_credentials() -> tuple[str, str]:
    """Username and password for the account created with the users table."""
    return (
        os.getenv("ADMIN_USERNAME", "admin"),
        os.getenv("ADMIN_PASSWORD", "admin123"),
    )


def authenticate(db: Session, username: str, password: str) -> Optional[User]:
    """Return the matching user from the database, or None."""
    user = db.scalar(select(User).where(User.username == username))
    if user is None:
        # Burn the same time as a real check so usernames cannot be enumerated.
        verify_password(password, _dummy_hash())
        return None
    if not verify_password(password, user.password_hash):
        return None
    return user


def create_access_token(username: str, role: str) -> str:
    """Signed JWT carrying the subject, its role and an expiry."""
    now = datetime.now(timezone.utc)
    claims = {
        "sub": username,
        "role": role,
        "iat": now,
        "exp": now + timedelta(seconds=SESSION_MAX_AGE),
    }
    return jwt.encode(claims, _secret_key(), algorithm=JWT_ALGORITHM)


def read_access_token(token: Optional[str]) -> Optional[dict[str, Any]]:
    """Return the verified claims of a valid, unexpired token, else None."""
    if not token:
        return None
    try:
        return jwt.decode(
            token,
            _secret_key(),
            algorithms=[JWT_ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
    except jwt.InvalidTokenError:
        # Bad signature, wrong algorithm, expired, missing claims, not a JWT...
        return None


def bearer_token(request: Request) -> Optional[str]:
    """Extract the token from an ``Authorization: Bearer`` header, if any."""
    header = request.headers.get("Authorization")
    if not header:
        return None
    scheme, _, value = header.partition(" ")
    if scheme.lower() != "bearer":
        return None
    return value.strip() or None


def session_username(request: Request) -> Optional[str]:
    """Subject of the request's JWT, from the Bearer header or the cookie."""
    token = bearer_token(request) or request.cookies.get(SESSION_COOKIE)
    claims = read_access_token(token)
    subject = claims.get("sub") if claims else None
    return subject if isinstance(subject, str) and subject else None

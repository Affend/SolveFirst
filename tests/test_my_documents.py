"""Offline tests for GET /me/documents, the signed-in user's own uploads.

The tests run the endpoint against an in-memory SQLite database in place of TiDB, and sign
their own access tokens with the legacy HS256 secret, so neither TiDB nor Supabase is needed.
"""

import dataclasses
import time
from datetime import datetime, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.dialects.mysql import MEDIUMBLOB, MEDIUMTEXT
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.auth as auth
from app.database import Base, get_db
from app.main import app
from app.models import Document, Problem

SUPABASE_URL = "https://example-project.supabase.co"
SECRET = "legacy-project-jwt-secret-of-32-bytes+"
USER_ID = "8c0f5b8e-1d2a-4c5e-9f00-123456789abc"
OTHER_USER_ID = "1f2e3d4c-0000-4000-8000-0000000000aa"


# SQLite has no MySQL-only column types: store them as its plain BLOB and TEXT.
@compiles(MEDIUMBLOB, "sqlite")
def _mediumblob_on_sqlite(element, compiler, **kw):
    return "BLOB"


@compiles(MEDIUMTEXT, "sqlite")
def _mediumtext_on_sqlite(element, compiler, **kw):
    return "TEXT"


@pytest.fixture(autouse=True)
def supabase_configured(monkeypatch):
    configured = dataclasses.replace(auth.settings, supabase_url=SUPABASE_URL, supabase_jwt_secret=SECRET)
    monkeypatch.setattr(auth, "settings", configured)


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    make_session = sessionmaker(engine)

    def session_for_request():
        with make_session() as session:
            yield session

    app.dependency_overrides[get_db] = session_for_request
    with make_session() as session:
        yield session
    app.dependency_overrides.pop(get_db, None)


def make_token(user_id: str = USER_ID) -> str:
    claims = {
        "sub": user_id,
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        "exp": int(time.time()) + 3600,
    }
    return jwt.encode(claims, SECRET, algorithm="HS256")


def add_document(db, name: str, uploaded_by: str | None, status: str, created_at: datetime, problems: int = 0):
    document = Document(
        filename=f"{name}.pdf",
        stored_path=f"uploads/{name}.pdf",
        file_sha256=name.ljust(64, "0")[:64],
        page_count=10,
        status=status,
        uploaded_by=uploaded_by,
        created_at=created_at,
    )
    document.problems = [
        Problem(position=n, title=f"Problem {n}", given="", asked="", concept="") for n in range(1, problems + 1)
    ]
    db.add(document)
    db.commit()
    return document


def get_my_documents(token: str | None):
    client = TestClient(app)  # without "with": no startup code, so TiDB is never contacted
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.get("/me/documents", headers=headers)


def test_guest_must_sign_in():
    assert get_my_documents(None).status_code == 401


def test_lists_only_my_documents_newest_first(db):
    start = datetime(2026, 12, 1, 9, 0)
    add_document(db, "older", USER_ID, "processed", start, problems=2)
    add_document(db, "newer", USER_ID, "uploaded", start + timedelta(days=1))
    add_document(db, "someone-else", OTHER_USER_ID, "processed", start, problems=1)
    add_document(db, "guest-upload", None, "processed", start)

    response = get_my_documents(make_token())

    assert response.status_code == 200
    rows = response.json()
    assert [row["filename"] for row in rows] == ["newer.pdf", "older.pdf"]
    assert rows[0]["status"] == "uploaded" and rows[0]["problem_count"] == 0
    assert rows[1]["status"] == "processed" and rows[1]["problem_count"] == 2
    assert rows[1]["page_count"] == 10
    assert len(rows[1]["document_id"]) > 0


def test_user_without_uploads_gets_an_empty_list(db):
    add_document(db, "someone-else", OTHER_USER_ID, "processed", datetime(2026, 12, 1))
    response = get_my_documents(make_token())
    assert response.status_code == 200
    assert response.json() == []

"""Offline tests for GET /me/documents, the signed-in user's own uploads, and for how
POST /documents adds a deck to that list.

The tests run the endpoint against an in-memory SQLite database in place of TiDB, and sign
their own access tokens with the legacy HS256 secret, so neither TiDB nor Supabase is needed.
"""

import dataclasses
import time
from datetime import datetime, timedelta

import jwt
import pymupdf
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
from app.models import Document, Problem, UserDocument, link_first_uploaders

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
def engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return engine


@pytest.fixture
def db(engine):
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


def add_document(
    db, name: str, owners: list[str], status: str, added_at: datetime, problems: int = 0
) -> Document:
    """A stored deck in the "My study guides" list of each user in owners."""
    document = Document(
        filename=f"{name}.pdf",
        stored_path=f"uploads/{name}.pdf",
        file_sha256=name.ljust(64, "0")[:64],
        page_count=10,
        status=status,
        uploaded_by=owners[0] if owners else None,
        created_at=added_at,
    )
    document.problems = [
        Problem(position=n, title=f"Problem {n}", given="", asked="", concept="") for n in range(1, problems + 1)
    ]
    db.add(document)
    db.flush()
    db.add_all(UserDocument(user_id=owner, document_id=document.id, added_at=added_at) for owner in owners)
    db.commit()
    return document


def auth_headers(token: str | None) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"} if token else {}


def get_my_documents(token: str | None):
    client = TestClient(app)  # without "with": no startup code, so TiDB is never contacted
    return client.get("/me/documents", headers=auth_headers(token))


def upload(pdf_bytes: bytes, token: str | None):
    client = TestClient(app)
    files = {"file": ("week-1.pdf", pdf_bytes, "application/pdf")}
    return client.post("/documents", files=files, headers=auth_headers(token))


@pytest.fixture
def pdf_bytes(bucket):
    """A small PDF. Uploads go to the in-memory bucket from conftest.py, not to RustFS or S3."""
    document = pymupdf.open()
    document.new_page().insert_text((50, 80), "Example 1: find the dynamic range")
    return document.tobytes()


def test_guest_must_sign_in():
    assert get_my_documents(None).status_code == 401


def test_lists_only_my_documents_newest_first(db):
    start = datetime(2026, 12, 1, 9, 0)
    add_document(db, "older", [USER_ID], "processed", start, problems=2)
    add_document(db, "newer", [USER_ID], "uploaded", start + timedelta(days=1))
    add_document(db, "someone-else", [OTHER_USER_ID], "processed", start, problems=1)
    add_document(db, "guest-upload", [], "processed", start)

    response = get_my_documents(make_token())

    assert response.status_code == 200
    rows = response.json()
    assert [row["filename"] for row in rows] == ["newer.pdf", "older.pdf"]
    assert rows[0]["status"] == "uploaded" and rows[0]["problem_count"] == 0
    assert rows[1]["status"] == "processed" and rows[1]["problem_count"] == 2
    assert rows[1]["page_count"] == 10
    assert len(rows[1]["document_id"]) > 0


def test_user_without_uploads_gets_an_empty_list(db):
    add_document(db, "someone-else", [OTHER_USER_ID], "processed", datetime(2026, 12, 1))
    response = get_my_documents(make_token())
    assert response.status_code == 200
    assert response.json() == []


def test_shared_deck_is_listed_for_every_owner(db):
    add_document(db, "shared", [OTHER_USER_ID, USER_ID], "processed", datetime(2026, 12, 1), problems=3)
    for user_id in (USER_ID, OTHER_USER_ID):
        rows = get_my_documents(make_token(user_id)).json()
        assert [(row["filename"], row["problem_count"]) for row in rows] == [("shared.pdf", 3)]


def test_upload_adds_the_deck_to_my_documents(db, pdf_bytes):
    response = upload(pdf_bytes, make_token())
    assert response.status_code == 200
    rows = get_my_documents(make_token()).json()
    assert [row["document_id"] for row in rows] == [response.json()["document_id"]]
    assert rows[0]["status"] == "uploaded"


def test_processed_deck_uploaded_again_by_another_user_is_listed_for_both(db, pdf_bytes):
    first = upload(pdf_bytes, make_token(OTHER_USER_ID)).json()
    document = db.query(Document).one()
    document.status = "processed"  # as if OTHER_USER_ID found its problems already
    document.problems = [Problem(position=1, title="Problem 1", given="", asked="", concept="")]
    db.commit()

    second = upload(pdf_bytes, make_token()).json()

    assert second["document_id"] == first["document_id"]
    assert second["already_uploaded"] is True and second["status"] == "processed"
    for user_id in (USER_ID, OTHER_USER_ID):
        rows = get_my_documents(make_token(user_id)).json()
        assert [(row["document_id"], row["status"], row["problem_count"]) for row in rows] == [
            (first["document_id"], "processed", 1)
        ]


def test_uploading_the_same_file_twice_lists_it_once(db, pdf_bytes):
    upload(pdf_bytes, make_token())
    upload(pdf_bytes, make_token())
    assert len(get_my_documents(make_token()).json()) == 1


def test_upload_stores_the_pdf_in_the_bucket(db, pdf_bytes, bucket):
    upload(pdf_bytes, None)
    assert list(bucket.objects.values()) == [pdf_bytes]


def test_guest_upload_is_in_no_list(db, pdf_bytes):
    assert upload(pdf_bytes, None).status_code == 200
    assert db.query(UserDocument).count() == 0


def test_link_first_uploaders_keeps_older_uploads_listed(engine, db):
    older = add_document(db, "older", [], "processed", datetime(2026, 11, 1))
    older.uploaded_by = USER_ID  # uploaded before user_documents existed
    db.commit()

    link_first_uploaders(engine)

    rows = get_my_documents(make_token()).json()
    assert [row["filename"] for row in rows] == ["older.pdf"]
    assert rows[0]["added_at"].startswith("2026-11-01")


# ---------- DELETE /me/documents/{id}: remove a deck from "My study guides" ----------


def delete_my_document(document_id: str, token: str | None):
    client = TestClient(app)
    return client.delete(f"/me/documents/{document_id}", headers=auth_headers(token))


def test_guest_cannot_delete(db):
    document = add_document(db, "mine", [USER_ID], "processed", datetime(2026, 12, 1))
    assert delete_my_document(document.public_id, None).status_code == 401
    assert db.query(UserDocument).count() == 1


def test_deleting_my_only_copy_removes_the_document_and_its_pdf(db, pdf_bytes, bucket):
    document_id = upload(pdf_bytes, make_token()).json()["document_id"]
    assert len(bucket.objects) == 1

    response = delete_my_document(document_id, make_token())

    assert response.status_code == 204
    assert get_my_documents(make_token()).json() == []
    db.expire_all()
    assert db.query(Document).count() == 0
    assert db.query(UserDocument).count() == 0
    assert bucket.objects == {}
    assert TestClient(app).get(f"/documents/{document_id}/problems").status_code == 404


def test_deleting_a_shared_deck_keeps_it_for_the_other_owner(db, pdf_bytes, bucket):
    document_id = upload(pdf_bytes, make_token()).json()["document_id"]
    upload(pdf_bytes, make_token(OTHER_USER_ID))

    assert delete_my_document(document_id, make_token()).status_code == 204

    assert get_my_documents(make_token()).json() == []
    assert [row["document_id"] for row in get_my_documents(make_token(OTHER_USER_ID)).json()] == [document_id]
    db.expire_all()
    assert db.query(Document).one().uploaded_by is None  # no record of the user who removed it
    assert len(bucket.objects) == 1


def test_cannot_delete_a_deck_that_is_not_in_my_list(db):
    theirs = add_document(db, "theirs", [OTHER_USER_ID], "processed", datetime(2026, 12, 1))

    assert delete_my_document(theirs.public_id, make_token()).status_code == 404
    assert delete_my_document("no-such-deck", make_token()).status_code == 404
    db.expire_all()
    assert db.query(UserDocument).count() == 1


def test_deleting_a_sample_from_my_list_keeps_the_sample(db):
    sample = add_document(db, "sample", [USER_ID], "processed", datetime(2026, 12, 1))
    sample.is_sample = True
    db.commit()

    assert delete_my_document(sample.public_id, make_token()).status_code == 204

    assert get_my_documents(make_token()).json() == []
    db.expire_all()
    assert db.query(Document).count() == 1


def test_uploading_again_after_delete_works(db, pdf_bytes, bucket):
    first = upload(pdf_bytes, make_token()).json()["document_id"]
    delete_my_document(first, make_token())

    second = upload(pdf_bytes, make_token()).json()

    assert second["already_uploaded"] is False and second["document_id"] != first
    assert [row["document_id"] for row in get_my_documents(make_token()).json()] == [second["document_id"]]
    assert list(bucket.objects.values()) == [pdf_bytes]

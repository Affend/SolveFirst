"""Offline tests for the retention policy: guest uploads are deleted 7 days after their last
upload (app/retention.py). They use the in-memory database and bucket from conftest.py."""

import dataclasses
import time
from datetime import datetime, timedelta

import jwt
import pymupdf
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

import app.auth as auth
import app.retention as retention
from app.main import app
from app.models import GUEST_RETENTION, Document, UserDocument, upgrade_old_tables, utc_now

SUPABASE_URL = "https://example-project.supabase.co"
SECRET = "legacy-project-jwt-secret-of-32-bytes+"
USER_ID = "8c0f5b8e-1d2a-4c5e-9f00-123456789abc"


@pytest.fixture(autouse=True)
def supabase_configured(monkeypatch):
    configured = dataclasses.replace(auth.settings, supabase_url=SUPABASE_URL, supabase_jwt_secret=SECRET)
    monkeypatch.setattr(auth, "settings", configured)


def make_token(user_id: str = USER_ID) -> str:
    claims = {"sub": user_id, "aud": "authenticated", "iss": f"{SUPABASE_URL}/auth/v1", "exp": int(time.time()) + 3600}
    return jwt.encode(claims, SECRET, algorithm="HS256")


@pytest.fixture
def pdf_bytes(bucket):
    document = pymupdf.open()
    document.new_page().insert_text((50, 80), "Example 1: find the dynamic range")
    return document.tobytes()


def upload(pdf_bytes: bytes, token: str | None = None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    files = {"file": ("week-1.pdf", pdf_bytes, "application/pdf")}
    return TestClient(app).post("/documents", files=files, headers=headers)


def expire(db, document_id: str) -> None:
    """Move a deck's deletion time into the past, as if 7 days went by."""
    document = db.query(Document).filter_by(public_id=document_id).one()
    document.expires_at = utc_now() - timedelta(minutes=1)
    db.commit()


def test_guest_upload_expires_after_seven_days(db, pdf_bytes):
    before = utc_now().replace(microsecond=0)
    body = upload(pdf_bytes).json()

    expires_at = datetime.fromisoformat(body["expires_at"]).replace(tzinfo=None)
    assert before + GUEST_RETENTION <= expires_at <= utc_now() + GUEST_RETENTION


def test_signed_in_upload_does_not_expire(db, pdf_bytes):
    assert upload(pdf_bytes, make_token()).json()["expires_at"] is None


def test_signed_in_upload_of_a_guest_deck_keeps_it(db, pdf_bytes):
    document_id = upload(pdf_bytes).json()["document_id"]

    body = upload(pdf_bytes, make_token()).json()

    assert body["document_id"] == document_id and body["expires_at"] is None


def test_guest_upload_of_a_signed_in_deck_does_not_expire(db, pdf_bytes):
    upload(pdf_bytes, make_token())
    assert upload(pdf_bytes).json()["expires_at"] is None


def test_new_guest_upload_starts_the_seven_days_again(db, pdf_bytes):
    document_id = upload(pdf_bytes).json()["document_id"]
    expire(db, document_id)

    body = upload(pdf_bytes).json()

    assert body["document_id"] == document_id
    assert datetime.fromisoformat(body["expires_at"]).replace(tzinfo=None) > utc_now()


def test_expired_deck_answers_404_before_it_is_deleted(db, pdf_bytes):
    document_id = upload(pdf_bytes).json()["document_id"]
    expire(db, document_id)

    client = TestClient(app)
    assert client.get(f"/documents/{document_id}/problems").status_code == 404
    assert client.post(f"/documents/{document_id}/process").status_code == 404
    assert client.get(f"/documents/{document_id}/pages/1/image").status_code == 404


def test_sweep_deletes_expired_guest_decks_and_their_pdfs(engine, db, pdf_bytes, bucket):
    expired_id = upload(pdf_bytes).json()["document_id"]
    expire(db, expired_id)
    other = pymupdf.open()
    other.new_page().insert_text((50, 80), "Example 2")
    fresh_id = upload(other.tobytes()).json()["document_id"]

    assert retention.delete_expired_documents(engine) == 1

    db.expire_all()
    assert [document.public_id for document in db.query(Document).all()] == [fresh_id]
    assert len(bucket.objects) == 1


def test_sweep_keeps_a_deck_that_a_user_has_in_their_list(engine, db, pdf_bytes):
    document_id = upload(pdf_bytes).json()["document_id"]
    expire(db, document_id)
    document = db.query(Document).one()
    db.add(UserDocument(user_id=USER_ID, document_id=document.id))
    db.commit()

    assert retention.delete_expired_documents(engine) == 0

    db.expire_all()
    assert db.query(Document).one().expires_at is None


def test_sweep_skips_a_deck_that_is_being_processed(engine, db, pdf_bytes):
    document_id = upload(pdf_bytes).json()["document_id"]
    expire(db, document_id)
    db.query(Document).one().processing_started_at = utc_now().replace(microsecond=0)
    db.commit()

    assert retention.delete_expired_documents(engine) == 0


def test_sweep_never_deletes_a_sample(engine, db, pdf_bytes):
    document_id = upload(pdf_bytes).json()["document_id"]
    expire(db, document_id)
    db.query(Document).one().is_sample = True
    db.commit()

    assert retention.delete_expired_documents(engine) == 0


def test_upgrade_gives_old_guest_uploads_seven_days_from_now():
    engine = create_engine("sqlite://")
    columns = [
        "id INTEGER PRIMARY KEY", "is_sample BOOLEAN NOT NULL DEFAULT 0", "public_id VARCHAR(32)",
        "uploaded_by VARCHAR(36)", "ai_examples BOOLEAN NOT NULL DEFAULT 0", "processing_started_at DATETIME",
    ]
    with engine.begin() as connection:
        connection.execute(text(f"CREATE TABLE documents ({', '.join(columns)})"))
        connection.execute(text("CREATE TABLE problems (id INTEGER PRIMARY KEY, page_number INT, final_answer TEXT, ai_generated BOOLEAN NOT NULL DEFAULT 0)"))
        connection.execute(text("CREATE TABLE steps (id INTEGER PRIMARY KEY, formula TEXT, work TEXT, result TEXT)"))
        connection.execute(text("CREATE TABLE user_documents (id INTEGER PRIMARY KEY, user_id VARCHAR(36), document_id INT)"))
        connection.execute(text("INSERT INTO documents (id, public_id, is_sample) VALUES (1, 'guest', 0), (2, 'owned', 0), (3, 'sample', 1)"))
        connection.execute(text(f"INSERT INTO user_documents (user_id, document_id) VALUES ('{USER_ID}', 2)"))

    upgrade_old_tables(engine)

    assert "expires_at" in {column["name"] for column in inspect(engine).get_columns("documents")}
    with engine.connect() as connection:
        rows = dict(connection.execute(text("SELECT public_id, expires_at FROM documents")).all())
    assert rows["owned"] is None and rows["sample"] is None
    assert datetime.fromisoformat(str(rows["guest"])) > utc_now() + GUEST_RETENTION - timedelta(minutes=1)

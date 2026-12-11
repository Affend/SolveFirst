"""Offline tests for the processing status: the backend saves when a processing starts, so every
tab and a reloaded page show the same timer, and a second request does not call Gemini again.

Gemini is never called: app.main.extract_problems is replaced by a fake.
"""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

import app.main as main
from app.gemini import GeminiBusyError
from app.main import app
from app.models import Document, Page, Problem, utc_now
from app.schemas import ExtractionResult


@pytest.fixture
def pdf(monkeypatch, tmp_path):
    path = tmp_path / "deck.pdf"
    path.write_bytes(b"%PDF-test")
    monkeypatch.setattr(main, "stored_pdf_path", lambda document: path)


def add_deck(db, status: str = "uploaded", processing_started_at=None) -> str:
    document = Document(
        filename="week-1.pdf",
        stored_path="uploads/week-1.pdf",
        file_sha256="b" * 64,
        page_count=1,
        status=status,
        processing_started_at=processing_started_at,
    )
    document.pages = [Page(page_number=1, text="Example 1")]
    if status == "processed":
        document.problems = [Problem(position=1, title="Old", given="", asked="", concept="")]
    db.add(document)
    db.commit()
    return document.public_id


def started_at(db, document_id: str):
    db.expire_all()  # read what the endpoint saved, not the copy in this session
    return db.scalar(select(Document.processing_started_at).where(Document.public_id == document_id))


def test_the_start_is_saved_while_gemini_works_and_cleared_after(db, pdf, monkeypatch):
    document_id = add_deck(db)
    seen = []

    def fake_extract(pdf_bytes, page_texts, use_lite=False, ai_examples=False):
        seen.append(started_at(db, document_id))
        return ExtractionResult.model_validate({"problems": []}), "main"

    monkeypatch.setattr(main, "extract_problems", fake_extract)
    response = TestClient(app).post(f"/documents/{document_id}/process")

    assert response.status_code == 200
    assert seen[0] is not None and seen[0].microsecond == 0
    assert abs(utc_now() - seen[0]) < timedelta(seconds=5)
    assert started_at(db, document_id) is None
    assert response.json()["processing_started_at"] is None


def test_the_start_is_cleared_when_gemini_fails(db, pdf, monkeypatch):
    document_id = add_deck(db)

    def failing_extract(*args, **kwargs):
        raise GeminiBusyError()

    monkeypatch.setattr(main, "extract_problems", failing_extract)
    response = TestClient(app).post(f"/documents/{document_id}/process")

    assert response.status_code == 503
    assert started_at(db, document_id) is None


def test_a_second_request_while_processing_is_refused(db, pdf, monkeypatch):
    document_id = add_deck(db, status="processed", processing_started_at=utc_now() - timedelta(seconds=30))
    monkeypatch.setattr(main, "extract_problems", lambda *args, **kwargs: pytest.fail("Gemini was called"))

    response = TestClient(app).post(f"/documents/{document_id}/process?force=true")

    assert response.status_code == 409
    assert "already being processed" in response.json()["detail"]


def test_a_start_from_a_stopped_server_is_ignored(db, pdf, monkeypatch):
    long_ago = utc_now() - main.MAX_PROCESSING_TIME - timedelta(minutes=1)
    document_id = add_deck(db, processing_started_at=long_ago)
    monkeypatch.setattr(
        main, "extract_problems", lambda *args, **kwargs: (ExtractionResult.model_validate({"problems": []}), "main")
    )

    response = TestClient(app).post(f"/documents/{document_id}/process")

    assert response.status_code == 200
    assert started_at(db, document_id) is None


def test_the_problems_show_a_running_processing_in_utc(db):
    start = utc_now().replace(microsecond=0) - timedelta(seconds=42)
    document_id = add_deck(db, status="processed", processing_started_at=start)

    body = TestClient(app).get(f"/documents/{document_id}/problems").json()

    assert body["processing_started_at"] == start.isoformat() + "Z"

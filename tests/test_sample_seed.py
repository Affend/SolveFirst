"""Offline tests for the sample decks in SAMPLE_DECKS_DIR: the backend stores each PDF once,
finds its problems with Gemini once, and answers from TiDB after that.

Gemini is never called: app.samples.extract_problems is replaced by a fake. TiDB and S3 are the
in-memory stand-ins from conftest.py.
"""

import dataclasses
import hashlib

import pymupdf
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

import app.samples as samples
from app.gemini import GeminiBusyError
from app.main import app
from app.models import Document
from app.schemas import ExtractionResult

EXTRACTION = {
    "problems": [
        {
            "title": "Encode the sequence",
            "page_number": 1,
            "given": "p(a) = 0.5",
            "asked": "The tag",
            "concept": "Arithmetic coding",
            "final_answer": "0.25",
            "steps": [
                {
                    "text": "Split the interval.",
                    "formula": "",
                    "work": [],
                    "result": "",
                    "reason": "Each symbol narrows the interval.",
                    "page_number": 1,
                    "source_quote": "Example 1",
                    "ai_derived": False,
                }
            ],
        }
    ]
}


def make_pdf(text: str) -> bytes:
    document = pymupdf.open()
    document.new_page().insert_text((72, 72), text)
    return document.tobytes()


@pytest.fixture
def folder(tmp_path, monkeypatch):
    configured = dataclasses.replace(samples.settings, sample_decks_dir=tmp_path)
    monkeypatch.setattr(samples, "settings", configured)
    return tmp_path


@pytest.fixture
def gemini(monkeypatch):
    calls = []

    def fake_extract(pdf_bytes, page_texts, use_lite=False, ai_examples=False):
        calls.append(page_texts)
        return ExtractionResult.model_validate(EXTRACTION), "fake-model"

    monkeypatch.setattr(samples, "extract_problems", fake_extract)
    return calls


def test_a_new_pdf_is_stored_processed_and_listed(engine, db, bucket, folder, gemini):
    pdf = make_pdf("Example 1: arithmetic coding")
    (folder / "Arithmetic Coding Sample Deck.pdf").write_bytes(pdf)

    samples.seed_sample_decks(engine)

    document = db.scalar(select(Document))
    assert document.is_sample
    assert document.status == "processed"
    assert document.filename == "Arithmetic Coding Sample Deck.pdf"
    assert document.model_name == "fake-model"
    assert document.processing_started_at is None
    assert [problem.title for problem in document.problems] == ["Encode the sequence"]
    assert document.problems[0].steps[0].quote_verified
    assert f"pdfs/{hashlib.sha256(pdf).hexdigest()}.pdf" in bucket.objects
    assert len(gemini) == 1

    [listed] = TestClient(app).get("/samples").json()
    assert listed["document_id"] == document.public_id
    assert listed["problem_count"] == 1
    assert listed["ready"]


def test_a_processed_sample_is_not_sent_to_gemini_again(engine, db, bucket, folder, gemini):
    (folder / "N-point DFT Sample Deck.pdf").write_bytes(make_pdf("Example 1: DFT"))

    samples.seed_sample_decks(engine)
    samples.seed_sample_decks(engine)  # the next start

    assert len(gemini) == 1
    assert len(db.scalars(select(Document)).all()) == 1


def test_an_earlier_upload_of_the_same_file_becomes_the_sample(engine, db, bucket, folder, gemini):
    pdf = make_pdf("Example 1: ADC")
    response = TestClient(app).post("/documents", files={"file": ("adc.pdf", pdf, "application/pdf")})
    (folder / "Analog-to-Digital Conversion (ADC) Sample Deck.pdf").write_bytes(pdf)

    samples.seed_sample_decks(engine)

    db.expire_all()
    [document] = db.scalars(select(Document)).all()
    assert document.public_id == response.json()["document_id"]
    assert document.is_sample
    assert document.status == "processed"


def test_a_gemini_failure_leaves_the_sample_unprocessed_for_the_next_start(
    engine, db, bucket, folder, gemini, monkeypatch
):
    (folder / "deck.pdf").write_bytes(make_pdf("Example 1"))
    calls = []

    def busy(*args, **kwargs):
        calls.append(1)
        raise GeminiBusyError("busy")

    monkeypatch.setattr(samples, "extract_problems", busy)
    monkeypatch.setattr(samples, "BUSY_WAIT_SECONDS", 0)
    samples.seed_sample_decks(engine)  # logs the error, does not raise

    document = db.scalar(select(Document))
    assert len(calls) == samples.BUSY_TRIES
    assert document.status == "uploaded"
    assert document.processing_started_at is None
    [listed] = TestClient(app).get("/samples").json()
    assert listed["document_id"] == document.public_id
    assert not listed["ready"]


def test_a_busy_gemini_is_asked_again(engine, db, bucket, folder, gemini, monkeypatch):
    (folder / "deck.pdf").write_bytes(make_pdf("Example 1"))
    answer_later = samples.extract_problems  # the fake from the gemini fixture
    calls = []

    def busy_once(*args, **kwargs):
        calls.append(1)
        if len(calls) == 1:
            raise GeminiBusyError("busy")
        return answer_later(*args, **kwargs)

    monkeypatch.setattr(samples, "extract_problems", busy_once)
    monkeypatch.setattr(samples, "BUSY_WAIT_SECONDS", 0)
    samples.seed_sample_decks(engine)

    assert len(calls) == 2
    assert db.scalar(select(Document)).status == "processed"


def test_files_that_are_not_pdfs_are_skipped(engine, db, bucket, folder, gemini):
    (folder / "notes.txt").write_text("not a deck")
    (folder / "broken.pdf").write_bytes(b"not a pdf")
    (folder / "deck.pdf").write_bytes(make_pdf("Example 1"))

    samples.seed_sample_decks(engine)

    assert [document.filename for document in db.scalars(select(Document)).all()] == ["deck.pdf"]


def test_a_missing_folder_stores_nothing(engine, db, bucket, tmp_path, monkeypatch, gemini):
    configured = dataclasses.replace(samples.settings, sample_decks_dir=tmp_path / "missing")
    monkeypatch.setattr(samples, "settings", configured)

    samples.seed_sample_decks(engine)

    assert db.scalars(select(Document)).all() == []


# ---------- Opening a sample that is not ready yet: POST /samples/{file}/open ----------


def test_a_sample_that_is_not_stored_is_listed_as_not_ready(engine, db, bucket, folder):
    (folder / "N-point DFT Sample Deck.pdf").write_bytes(make_pdf("Example 1: DFT"))

    [listed] = TestClient(app).get("/samples").json()

    assert listed["filename"] == "N-point DFT Sample Deck.pdf"
    assert listed["document_id"] is None
    assert not listed["ready"]


def test_opening_a_sample_stores_and_processes_it_once(engine, db, bucket, folder, gemini):
    (folder / "N-point DFT Sample Deck.pdf").write_bytes(make_pdf("Example 1: DFT"))
    client = TestClient(app)

    first = client.post("/samples/N-point DFT Sample Deck.pdf/open")
    second = client.post("/samples/N-point%20DFT%20Sample%20Deck.pdf/open")

    assert first.status_code == 200
    assert first.json()["is_sample"]
    assert not first.json()["cached"]
    assert [problem["title"] for problem in first.json()["problems"]] == ["Encode the sequence"]
    assert second.json()["cached"]
    assert second.json()["document_id"] == first.json()["document_id"]
    assert len(gemini) == 1
    [listed] = client.get("/samples").json()
    assert listed["ready"]
    assert listed["document_id"] == first.json()["document_id"]


def test_opening_a_sample_reports_a_gemini_failure_and_can_be_tried_again(
    engine, db, bucket, folder, gemini, monkeypatch
):
    (folder / "deck.pdf").write_bytes(make_pdf("Example 1"))
    answer = samples.extract_problems

    def busy(*args, **kwargs):
        raise GeminiBusyError("busy")

    monkeypatch.setattr(samples, "extract_problems", busy)
    client = TestClient(app)
    failed = client.post("/samples/deck.pdf/open")
    monkeypatch.setattr(samples, "extract_problems", answer)
    retried = client.post("/samples/deck.pdf/open")

    assert failed.status_code == 503
    assert retried.status_code == 200
    assert db.scalar(select(Document)).processing_started_at is None


def test_only_files_in_the_sample_folder_can_be_opened(engine, db, bucket, folder, gemini):
    (folder / "deck.pdf").write_bytes(make_pdf("Example 1"))
    client = TestClient(app)

    assert client.post("/samples/other.pdf/open").status_code == 404
    assert client.post("/samples/..%2F.env/open").status_code == 404
    assert gemini == []

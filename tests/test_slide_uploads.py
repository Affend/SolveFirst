"""Offline tests for the upload formats and limits: PDF, PPTX and PPT (app/slides.py and
POST /documents).

Gotenberg is replaced by a fake HTTP client, TiDB by SQLite and S3 by the in-memory bucket from
conftest.py, so no service is needed.
"""

import base64
import dataclasses
import hashlib
import io
import zipfile

import pymupdf
import pytest
import urllib3
from fastapi.testclient import TestClient
from sqlalchemy import select

import app.main as main
import app.pdf_store as pdf_store
import app.slides as slides
from app.models import Document

GOTENBERG_URL = "http://gotenberg:3000"
PPTX_MIME = slides.MIME_TYPES["pptx"]


def make_pdf(pages: int) -> bytes:
    document = pymupdf.open()
    for number in range(1, pages + 1):
        document.new_page().insert_text((50, 80), f"Example {number}: Ohm's law")
    return document.tobytes()


def make_pptx() -> bytes:
    """Enough of a PPTX for the content check: a ZIP with ppt/presentation.xml."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("ppt/presentation.xml", "<presentation/>")
    return buffer.getvalue()


PPT = slides.OLE2_MAGIC + b"\x00" * 512


class FakeResponse:
    def __init__(self, status: int, body: bytes):
        self.status = status
        self.body = body

    def read(self, amount=None):
        return self.body[:amount]

    def release_conn(self):
        pass


class FakeGotenberg:
    """Answers every conversion with the same status and body, and keeps the requests."""

    def __init__(self, status: int = 200, body: bytes = b"", error: Exception | None = None):
        self.status, self.body, self.error = status, body, error
        self.requests = []
        self.headers = []

    def request(self, method, url, fields, headers=None, **kwargs):
        self.requests.append((url, fields))
        self.headers.append(headers)
        if self.error:
            raise self.error
        return FakeResponse(self.status, self.body)


def use_settings(monkeypatch, **changes):
    changed = dataclasses.replace(main.settings, **changes)
    monkeypatch.setattr(main, "settings", changed)
    monkeypatch.setattr(slides, "settings", changed)


@pytest.fixture(autouse=True)
def offline(db, bucket):
    """Every upload uses the SQLite database and the in-memory bucket from conftest.py."""


@pytest.fixture
def converter(monkeypatch):
    """Gotenberg is on, and answers with a 3-page PDF unless a test changes the fake."""
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL)
    fake = FakeGotenberg(body=make_pdf(3))
    monkeypatch.setattr(slides, "_http", lambda: fake)
    return fake


def upload(name: str, data: bytes, mime: str = "application/octet-stream"):
    return TestClient(main.app).post("/documents", files={"file": (name, data, mime)})


# ---------- GET /upload-limits ----------


def test_limits_without_a_converter_allow_pdf_only(monkeypatch):
    use_settings(monkeypatch, gotenberg_url=None, max_upload_mb=30, max_pages=150)
    limits = TestClient(main.app).get("/upload-limits").json()
    assert limits == {"formats": ["pdf"], "max_upload_mb": 30, "max_pages": 150}


def test_limits_with_a_converter_allow_powerpoint(converter):
    assert TestClient(main.app).get("/upload-limits").json()["formats"] == ["pdf", "pptx", "ppt"]


# ---------- Formats ----------


@pytest.mark.parametrize("name", ["deck.key", "deck.docx", "deck", "deck.pdf.exe"])
def test_other_formats_are_refused(converter, name):
    response = upload(name, b"%PDF-1.7")
    assert response.status_code == 415
    assert response.json()["detail"] == "Only PDF, PPTX and PPT files are supported."


def test_powerpoint_is_refused_without_a_converter(monkeypatch, bucket):
    use_settings(monkeypatch, gotenberg_url=None)
    response = upload("deck.pptx", make_pptx(), PPTX_MIME)
    assert response.status_code == 415
    assert "Export your slides as a PDF" in response.json()["detail"]


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("deck.pptx", b"plain text"),
        ("deck.pptx", b"PK\x03\x04 not a real zip"),
        ("deck.pptx", make_pdf(1)),
        ("deck.ppt", make_pptx()),  # a PPTX renamed to .ppt
    ],
)
def test_a_file_that_does_not_match_its_extension_never_reaches_the_converter(converter, bucket, name, data):
    response = upload(name, data)
    assert response.status_code == 415
    assert "isn't a real" in response.json()["detail"]
    assert converter.requests == []


def test_a_password_protected_pptx_is_named(converter, bucket):
    response = upload("deck.pptx", PPT)  # PowerPoint wraps an encrypted PPTX in an OLE2 file
    assert response.status_code == 400
    assert "password-protected" in response.json()["detail"]


def test_a_renamed_file_is_not_a_pdf(converter, bucket):
    response = upload("deck.pdf", b"hello")
    assert response.status_code == 415
    assert response.json()["detail"] == "This file isn't a real PDF file."


# ---------- PowerPoint conversion ----------


@pytest.mark.parametrize(("name", "data"), [("Week 3.pptx", make_pptx()), ("Week 3.PPT", PPT)])
def test_powerpoint_is_stored_as_the_converted_pdf(converter, bucket, db, monkeypatch, tmp_path, name, data):
    response = upload(name, data)

    assert response.status_code == 200, response.text
    assert response.json()["page_count"] == 3
    url, fields = converter.requests[0]
    assert url == f"{GOTENBERG_URL}/forms/libreoffice/convert"
    file_type = name.rsplit(".", 1)[1].lower()
    assert fields["files"] == (f"slides.{file_type}", data, slides.MIME_TYPES[file_type])  # not the user's name

    document = db.scalar(select(Document))
    assert document.filename == name
    assert document.file_sha256 == hashlib.sha256(data).hexdigest()
    assert document.pdf_sha256 == hashlib.sha256(converter.body).hexdigest()
    assert bucket.objects[f"pdfs/{document.file_sha256}.pdf"] == converter.body

    # The copy from the bucket passes the integrity check, so slide images work.
    monkeypatch.setattr(pdf_store, "PROJECT_ROOT", tmp_path)
    assert pdf_store.cached_pdf_path(document).read_bytes() == converter.body


def test_the_same_powerpoint_is_converted_once(converter, bucket, db):
    first = upload("deck.pptx", make_pptx()).json()
    second = upload("copy.pptx", make_pptx()).json()
    assert second["document_id"] == first["document_id"]
    assert second["already_uploaded"]
    assert len(converter.requests) == 1


def test_a_pdf_upload_keeps_no_second_fingerprint(converter, bucket, db):
    assert upload("deck.pdf", make_pdf(2), "application/pdf").status_code == 200
    assert db.scalar(select(Document)).pdf_sha256 is None
    assert converter.requests == []


@pytest.mark.parametrize(
    ("fake", "status", "words"),
    [
        (FakeGotenberg(status=400), 400, "could not be converted"),
        (FakeGotenberg(status=401), 502, "conversion failed"),
        (FakeGotenberg(status=429), 503, "busy"),
        (FakeGotenberg(status=503), 504, "took too long"),
        (FakeGotenberg(status=500), 502, "conversion failed"),
        (FakeGotenberg(body=b"<html>not a pdf</html>"), 502, "conversion failed"),
        (FakeGotenberg(error=urllib3.exceptions.NewConnectionError(None, "refused")), 503, "unreachable"),
    ],
)
def test_converter_failures_give_clear_answers(converter, bucket, db, monkeypatch, fake, status, words):
    monkeypatch.setattr(slides, "_http", lambda: fake)
    response = upload("deck.pptx", make_pptx())
    assert response.status_code == status
    assert words in response.json()["detail"]
    assert bucket.objects == {}
    assert db.scalar(select(Document)) is None


def test_the_converter_gets_no_credentials_without_basic_auth(converter, bucket, db, monkeypatch):
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL, gotenberg_basic_auth=None)
    assert upload("deck.pptx", make_pptx()).status_code == 200
    assert converter.headers == [None]


def test_the_converter_gets_basic_auth_when_it_is_set(converter, bucket, db, monkeypatch):
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL, gotenberg_basic_auth="solvefirst:s3cret")
    assert upload("deck.pptx", make_pptx()).status_code == 200
    expected = "Basic " + base64.b64encode(b"solvefirst:s3cret").decode()
    assert converter.headers == [{"authorization": expected}]


# ---------- Limits ----------


def test_the_size_limit_is_the_same_for_every_format(converter, bucket, monkeypatch):
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL, max_upload_mb=1)
    too_big = make_pptx() + b"\x00" * (1024 * 1024)
    for name in ("deck.pdf", "deck.pptx", "deck.ppt"):
        response = upload(name, too_big)
        assert response.status_code == 413
        assert response.json()["detail"] == "The file is larger than 1 MB, the upload limit."
    assert converter.requests == []


def test_a_converted_pdf_over_the_size_limit_is_refused(converter, bucket, monkeypatch):
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL, max_upload_mb=1)
    converter.body = b"%PDF-1.7" + b"\x00" * (1024 * 1024)
    response = upload("deck.pptx", make_pptx())
    assert response.status_code == 413
    assert "The PDF made from this file is larger than 1 MB" in response.json()["detail"]


@pytest.mark.parametrize(("name", "unit"), [("deck.pdf", "pages"), ("deck.pptx", "slides")])
def test_the_page_limit_is_the_same_for_every_format(converter, bucket, db, monkeypatch, name, unit):
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL, max_pages=2)
    data = make_pdf(3) if name.endswith(".pdf") else make_pptx()
    response = upload(name, data)
    assert response.status_code == 413
    assert response.json()["detail"] == f"This deck has 3 {unit}. The limit is 2 {unit}. Split the deck, then upload each part."
    assert bucket.objects == {}


def test_a_deck_at_the_page_limit_is_accepted(converter, bucket, db, monkeypatch):
    use_settings(monkeypatch, gotenberg_url=GOTENBERG_URL, max_pages=3)
    assert upload("deck.pptx", make_pptx()).status_code == 200

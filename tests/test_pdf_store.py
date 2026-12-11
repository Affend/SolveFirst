"""Offline tests for app/pdf_store.py: PDFs in the S3 bucket, the disk cache, and the copy of
old PDFs (from TiDB or uploads/) into the bucket. The bucket is the FakeS3 from conftest.py."""

import hashlib

import pytest
from sqlalchemy import create_engine
from sqlalchemy.dialects.mysql import MEDIUMBLOB, MEDIUMTEXT
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

import app.pdf_store as pdf_store
from app.database import Base
from app.models import Document, DocumentFile

PDF = b"%PDF-1.7 example slides"
SHA256 = hashlib.sha256(PDF).hexdigest()


@compiles(MEDIUMBLOB, "sqlite")
def _mediumblob_on_sqlite(element, compiler, **kw):
    return "BLOB"


@compiles(MEDIUMTEXT, "sqlite")
def _mediumtext_on_sqlite(element, compiler, **kw):
    return "TEXT"


@pytest.fixture
def project_root(tmp_path, monkeypatch):
    monkeypatch.setattr(pdf_store, "PROJECT_ROOT", tmp_path)
    return tmp_path


@pytest.fixture
def engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return engine


def make_document(sha256: str = SHA256) -> Document:
    return Document(filename="week-1.pdf", stored_path=f"uploads/{sha256}.pdf", file_sha256=sha256, page_count=1)


def test_saved_pdf_is_stored_under_its_fingerprint(bucket):
    pdf_store.save_pdf(SHA256, PDF)
    assert bucket.objects == {f"pdfs/{SHA256}.pdf": PDF}
    assert pdf_store.is_stored(make_document())


def test_missing_object_is_not_stored(bucket):
    assert not pdf_store.is_stored(make_document())


def test_cache_is_downloaded_from_the_bucket(bucket, project_root):
    pdf_store.save_pdf(SHA256, PDF)
    path = pdf_store.cached_pdf_path(make_document())
    assert path == project_root / "uploads" / f"{SHA256}.pdf"
    assert path.read_bytes() == PDF


def test_cached_file_is_used_without_the_bucket(bucket, project_root):
    (project_root / "uploads").mkdir()
    (project_root / "uploads" / f"{SHA256}.pdf").write_bytes(PDF)
    assert pdf_store.cached_pdf_path(make_document()).read_bytes() == PDF


def test_lost_or_changed_pdf_gives_none(bucket, project_root):
    assert pdf_store.cached_pdf_path(make_document()) is None
    bucket.objects[f"pdfs/{SHA256}.pdf"] = b"%PDF- some other file"
    assert pdf_store.cached_pdf_path(make_document()) is None


def test_old_pdfs_are_copied_from_tidb_pieces_and_from_disk(bucket, project_root, engine):
    disk_pdf = b"%PDF-1.7 only on disk"
    disk_sha = hashlib.sha256(disk_pdf).hexdigest()
    (project_root / "uploads").mkdir()
    (project_root / "uploads" / f"{disk_sha}.pdf").write_bytes(disk_pdf)
    lost_sha = "f" * 64

    with Session(engine) as db:
        in_tidb = make_document()
        in_tidb.files = [DocumentFile(piece=0, data=PDF[:10]), DocumentFile(piece=1, data=PDF[10:])]
        db.add_all([in_tidb, make_document(disk_sha), make_document(lost_sha)])
        db.commit()

    assert pdf_store.copy_old_pdfs_to_bucket(engine) == 2
    assert bucket.objects == {f"pdfs/{SHA256}.pdf": PDF, f"pdfs/{disk_sha}.pdf": disk_pdf}
    # A second start finds everything in the bucket and copies nothing.
    assert pdf_store.copy_old_pdfs_to_bucket(engine) == 0


def test_delete_removes_the_object_and_the_cached_file(bucket, project_root):
    pdf_store.save_pdf(SHA256, PDF)
    path = pdf_store.cached_pdf_path(make_document())
    assert path.exists()

    pdf_store.delete_pdf(make_document())

    assert bucket.objects == {}
    assert not path.exists()
    pdf_store.delete_pdf(make_document())  # a second delete finds nothing and does not fail

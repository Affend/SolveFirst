"""Where uploaded PDFs are kept.

An S3 bucket is the real storage: AWS S3 or any S3-compatible service. In local development it
is RustFS from compose.dev.yml. Free hosting servers (like Render's free tier) wipe their disk
on every restart and every sleep, so a PDF only on disk would disappear.

Each PDF is one object named pdfs/<sha256>.pdf, so identical uploads share one object. <sha256> is
the fingerprint of the uploaded file. For a PPTX or PPT upload, the object is the PDF made from it.

The uploads/ folder is only a cache: PyMuPDF needs a file to open, and reading from disk is
faster than fetching the PDF from the bucket on every slide image. If the cached file is
missing, it is downloaded again.

Older versions kept the PDFs in TiDB (table document_files, in pieces of 2 MB). At startup,
copy_old_pdfs_to_bucket() copies those PDFs into the bucket. It never deletes the old rows.
"""

import hashlib
import logging
import os
import uuid
from functools import cache
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from app.config import PROJECT_ROOT, settings
from app.models import Document, DocumentFile

logger = logging.getLogger("solvefirst.pdf_store")

KEY_PREFIX = "pdfs/"


@cache
def s3_client():
    """One S3 client for the whole process (boto3 clients are thread-safe)."""
    return boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id,
        aws_secret_access_key=settings.s3_secret_access_key,
        config=Config(
            # Path style (http://host/bucket/key) works with RustFS and every other S3 service.
            s3={"addressing_style": "path"},
            # Send checksums only where S3 requires them: not every S3-compatible service
            # accepts the extra checksums that new boto3 versions send by default.
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
            retries={"max_attempts": 3, "mode": "standard"},
        ),
    )


def object_key(sha256: str) -> str:
    """The name of a PDF in the bucket."""
    return f"{KEY_PREFIX}{sha256}.pdf"


def pdf_fingerprint(document: Document) -> str:
    """The SHA-256 of the stored PDF: the uploaded file, or the PDF converted from it."""
    return document.pdf_sha256 or document.file_sha256


def _cache_path(document: Document) -> Path:
    return PROJECT_ROOT / document.stored_path


def _write_cache(path: Path, pdf_bytes: bytes) -> None:
    # Write to a temporary name first, then rename: if several slide images are requested at
    # the same time, none of them can see a half-written file.
    path.parent.mkdir(exist_ok=True)
    temporary = path.with_name(f"{path.name}.{uuid.uuid4().hex}.tmp")
    temporary.write_bytes(pdf_bytes)
    os.replace(temporary, path)


def save_pdf(sha256: str, pdf_bytes: bytes) -> None:
    """Upload a PDF to the bucket. Uploading the same file again only replaces it."""
    s3_client().put_object(
        Bucket=settings.s3_bucket, Key=object_key(sha256), Body=pdf_bytes, ContentType="application/pdf"
    )


def delete_pdf(document: Document) -> None:
    """Remove a document's PDF from the bucket and from the disk cache. A missing copy is fine."""
    # S3 answers a delete of a missing object with success, so no 404 check is needed here.
    s3_client().delete_object(Bucket=settings.s3_bucket, Key=object_key(document.file_sha256))
    _cache_path(document).unlink(missing_ok=True)


def is_stored(document: Document) -> bool:
    """True if this document's PDF is in the bucket."""
    try:
        s3_client().head_object(Bucket=settings.s3_bucket, Key=object_key(document.file_sha256))
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return False
        raise
    return True


def _download(sha256: str) -> bytes | None:
    """The PDF from the bucket, or None if it is not there."""
    try:
        answer = s3_client().get_object(Bucket=settings.s3_bucket, Key=object_key(sha256))
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return None
        raise
    return answer["Body"].read()


def cached_pdf_path(document: Document) -> Path | None:
    """Path to the PDF on disk, downloaded from the bucket if the disk copy is gone.
    None if the PDF is lost."""
    path = _cache_path(document)
    if path.exists():
        return path

    pdf_bytes = _download(document.file_sha256)
    if not pdf_bytes or hashlib.sha256(pdf_bytes).hexdigest() != pdf_fingerprint(document):
        return None  # nothing stored, or the object is not the original file
    _write_cache(path, pdf_bytes)
    return path


def _stored_keys() -> set[str]:
    """The names of all PDFs in the bucket."""
    keys = set()
    pages = s3_client().get_paginator("list_objects_v2").paginate(Bucket=settings.s3_bucket, Prefix=KEY_PREFIX)
    for page in pages:
        keys.update(item["Key"] for item in page.get("Contents", []))
    return keys


def _old_copy(db: Session, document: Document) -> bytes | None:
    """The PDF from the disk cache or from the old TiDB pieces, if one of them is complete."""
    path = _cache_path(document)
    candidates = [path.read_bytes()] if path.exists() else []
    pieces = db.scalars(
        select(DocumentFile.data).where(DocumentFile.document_id == document.id).order_by(DocumentFile.piece)
    ).all()
    if pieces:
        candidates.append(b"".join(pieces))
    for pdf_bytes in candidates:
        if hashlib.sha256(pdf_bytes).hexdigest() == pdf_fingerprint(document):
            return pdf_bytes
    return None


def copy_old_pdfs_to_bucket(engine: Engine) -> int:
    """At startup: upload every PDF that so far exists only in TiDB or in uploads/.
    Returns how many were copied."""
    stored = _stored_keys()
    copied = 0
    missing = 0
    with Session(engine) as db:
        for document in db.scalars(select(Document)).all():
            if object_key(document.file_sha256) in stored:
                continue
            pdf_bytes = _old_copy(db, document)
            if pdf_bytes is None:
                missing += 1
                continue
            save_pdf(document.file_sha256, pdf_bytes)
            copied += 1
    if copied:
        logger.info("Copied %s PDF(s) from TiDB or uploads/ into the bucket.", copied)
    if missing:
        logger.warning("%s document(s) have no PDF anywhere. Their slide images answer 410.", missing)
    return copied

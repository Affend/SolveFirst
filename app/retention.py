"""The retention policy for guest uploads.

A guest has no "My study guides" list and cannot delete an upload. So a guest upload is kept for
GUEST_RETENTION (7 days) after its last upload, then deleted: the document, its page text, its
problems and steps, and the PDF in the bucket.

- A guest upload gets expires_at = upload time + GUEST_RETENTION. A new guest upload of the same
  file starts the 7 days again.
- A signed-in upload of the same file puts the deck in that user's list and clears expires_at:
  the deck then stays until its owners delete it.
- Samples never expire.

An expired deck answers 404 at once (see is_expired()). A background thread deletes the expired
decks at startup and then every CHECK_INTERVAL.
"""

import logging
import threading
from datetime import datetime, timedelta, timezone

from sqlalchemy import Engine, false, func, select
from sqlalchemy.orm import Session

from app.models import GUEST_RETENTION, Document, UserDocument, utc_now
from app.pdf_store import delete_pdf
from app.processing import processing_since

logger = logging.getLogger("solvefirst.retention")

CHECK_INTERVAL = timedelta(hours=1)


def guest_expiry() -> datetime:
    """When a guest upload made now is deleted (UTC, whole seconds, as DATETIME keeps them)."""
    return (utc_now() + GUEST_RETENTION).replace(microsecond=0)


def is_expired(document: Document) -> bool:
    """True when the deck is a guest upload whose retention time is over."""
    return document.expires_at is not None and document.expires_at <= utc_now()


def expires_at_utc(document: Document) -> datetime | None:
    """expires_at with its time zone, for the JSON answers. None when the deck does not expire."""
    if document.expires_at is None:
        return None
    return document.expires_at.replace(tzinfo=timezone.utc)


def delete_expired_documents(engine: Engine) -> int:
    """Delete every expired guest upload. Returns how many were deleted.

    A deck that is being processed now is skipped: the next check deletes it."""
    deleted = 0
    with Session(engine) as db:
        expired_ids = db.scalars(
            select(Document.id).where(Document.expires_at <= utc_now(), Document.is_sample == false())
        ).all()
        for document_id in expired_ids:
            # Lock the row and check again: an upload may have changed the deck since the query.
            document = db.scalar(select(Document).where(Document.id == document_id).with_for_update())
            if document is None or document.is_sample or not is_expired(document):
                db.rollback()
                continue
            owners = db.scalar(select(func.count(UserDocument.id)).where(UserDocument.document_id == document.id))
            if owners:
                document.expires_at = None  # a signed-in user keeps this deck in their list
                db.commit()
                continue
            if processing_since(document) is not None:
                db.rollback()
                continue
            db.delete(document)  # pages, problems, steps and old PDF pieces go with it
            db.commit()
            # Remove the file only after the commit. A new upload of the same file may have made a
            # new document meanwhile: then keep the file.
            reused = db.scalar(select(Document.id).where(Document.file_sha256 == document.file_sha256))
            if reused is None:
                delete_pdf(document)
            deleted += 1
    if deleted:
        logger.info("Deleted %s guest upload(s) older than %s days.", deleted, GUEST_RETENTION.days)
    return deleted


def keep_deleting_expired_documents(engine: Engine, stop: threading.Event) -> None:
    """Delete the expired guest uploads now and then every CHECK_INTERVAL, until stop is set."""
    while True:
        try:
            delete_expired_documents(engine)
        except Exception as error:  # keep the thread alive: the next check tries again
            # Log only the error type: database and S3 messages can contain host names.
            logger.error("Could not delete the expired guest uploads (%s).", type(error).__name__)
        if stop.wait(CHECK_INTERVAL.total_seconds()):
            return

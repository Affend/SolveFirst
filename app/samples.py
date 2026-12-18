"""The sample decks: stored results that open without an AI call and can't be re-processed.

Every PDF in SAMPLE_DECKS_DIR (default: frontend/public/sample-decks) becomes a sample. At each
start, the backend stores a new PDF there like an upload (S3 bucket and TiDB), finds its problems
with Gemini once, and marks it as a sample. The file's SHA-256 fingerprint finds it again later,
so a deck that is stored and processed already costs no Gemini call. To replace a sample, put
the new PDF in the folder and remove the old one: the new file has a new fingerprint.

A visitor who opens a sample before the startup has processed it does not wait for the next
start: POST /samples/{file}/open (app/main.py) stores and processes that deck at once.

Run from the project folder:

    python -m app.samples list
    python -m app.samples seed
    python -m app.samples add <document id>
    python -m app.samples remove <document id>

seed does the same as the startup, but waits for Gemini and then shows the result.
<document id> is the id in the web address: http://localhost:5173/documents/<document id>.
A sample is stored in the TiDB that .env points to: with the local TiDB from compose.dev.yml it
stays local, with the deployed TiDB it appears on the live site too. Samples can't be
re-processed: to update an added one, remove it, click "Find problems again" in the web app,
then add it again.
"""

import argparse
import hashlib
import logging
import sys
import time
from pathlib import Path

from botocore.exceptions import BotoCoreError, ClientError
from sqlalchemy import Engine, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import engine as default_engine
from app.ai import extract_problems
from app.ai_errors import AIBusyError, AIError
from app.models import Document, Page, utc_now
from app.pdf_store import is_stored, save_pdf
from app.pdf_text import NotAPdfError, UnreadablePdfError, extract_page_texts
from app.processing import build_problem_rows, end_processing, log_result, processing_since, save_result

logger = logging.getLogger("solvefirst.samples")

# How often process_sample looks again while another request or server process works on the
# same sample.
WAIT_SECONDS = 5
# Nobody waits for a sample, so an overloaded Gemini gets more tries than a visitor's request.
BUSY_TRIES = 3
BUSY_WAIT_SECONDS = 60


# ---------- Seeding: the PDFs in SAMPLE_DECKS_DIR ----------


def sample_files(folder: Path | None = None) -> list[Path]:
    """The sample PDFs in the folder (default: SAMPLE_DECKS_DIR), by name."""
    folder = folder or settings.sample_decks_dir
    if not folder.is_dir():
        return []
    return sorted(path for path in folder.iterdir() if path.is_file() and path.suffix.lower() == ".pdf")


def find_sample_file(file_name: str) -> Path | None:
    """The sample PDF with this exact name, or None. Only names from the folder listing match,
    so a name like "../.env" never reaches the disk."""
    return next((path for path in sample_files() if path.name == file_name), None)


_fingerprints: dict[tuple[Path, int, int], str] = {}


def file_sha256(path: Path) -> str:
    """The SHA-256 of a sample PDF. Kept in memory until the file changes, so listing the
    samples does not read every PDF again."""
    stat = path.stat()
    key = (path, stat.st_size, stat.st_mtime_ns)
    if key not in _fingerprints:
        _fingerprints[key] = hashlib.sha256(path.read_bytes()).hexdigest()
    return _fingerprints[key]


def store_sample(db: Session, path: Path, pdf_bytes: bytes) -> Document:
    """Find or store the deck in the file, marked as a sample."""
    sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    document = db.scalar(select(Document).where(Document.file_sha256 == sha256))
    if document is not None:
        if not is_stored(document):  # the object was lost: the file in the folder replaces it
            save_pdf(sha256, pdf_bytes)
        if not document.is_sample:  # someone uploaded the same file before
            document.is_sample = True
            db.commit()
        return document

    page_texts = extract_page_texts(pdf_bytes)
    document = Document(
        filename=path.name[:255],
        stored_path=f"uploads/{sha256}.pdf",
        file_sha256=sha256,
        page_count=len(page_texts),
        status="uploaded",
        is_sample=True,
    )
    document.pages = [Page(page_number=number, text=text) for number, text in enumerate(page_texts, start=1)]
    save_pdf(sha256, pdf_bytes)  # before the commit, as for an upload: a row never lacks its file
    db.add(document)
    try:
        db.commit()
    except IntegrityError:  # another server process stored the same file at the same moment
        db.rollback()
        return db.scalar(select(Document).where(Document.file_sha256 == sha256))
    logger.info("Sample %s stored: %s, %s pages.", document.id, document.filename, document.page_count)
    return document


def process_sample(db: Session, document_id: str, pdf_bytes: bytes) -> None:
    """Find the problems of a sample that is not processed yet, with Gemini, and store them.

    The processing start is saved as for POST /documents/{id}/process, so a second server
    process (or a visitor's tab) sees that it runs and does not call Gemini too."""
    while True:
        document = db.scalar(
            select(Document)
            .where(Document.public_id == document_id)
            .with_for_update()
            .execution_options(populate_existing=True)  # read the row again, not an older copy
        )
        if document is None or document.status == "processed":
            db.rollback()
            return
        if processing_since(document) is None:
            break
        db.rollback()  # another process works on it: look again once it may be done
        time.sleep(WAIT_SECONDS)

    started_at = utc_now().replace(microsecond=0)  # DATETIME keeps whole seconds
    document.processing_started_at = started_at
    page_texts = [page.text for page in document.pages]
    db.commit()

    db.close()  # give the connection back to the pool while Gemini works
    logger.info("Finding the problems of sample %s with Gemini.", document_id)
    try:
        extraction, model_used = extract_problems(pdf_bytes, page_texts)
        problems = build_problem_rows(extraction, page_texts)
    except Exception:
        end_processing(db, document_id, started_at)
        raise

    document = db.scalar(select(Document).where(Document.public_id == document_id).with_for_update())
    if document is None:
        db.rollback()
        return
    if document.processing_started_at == started_at:
        document.processing_started_at = None
    if document.status != "processed":
        save_result(document, problems, ai_examples=False, model_used=model_used)
        db.commit()  # all problems and steps are saved together, or not at all
        log_result(document, problems, model_used, "the samples")
        return
    db.commit()


def seed_sample(engine: Engine, path: Path) -> None:
    pdf_bytes = path.read_bytes()
    with Session(engine) as db:
        document = store_sample(db, path, pdf_bytes)
        if document.status == "processed":
            return
        document_id = document.public_id  # process_sample closes the session, which detaches document
        for attempt in range(1, BUSY_TRIES + 1):
            try:
                process_sample(db, document_id, pdf_bytes)
                return
            except AIBusyError:
                if attempt == BUSY_TRIES:
                    raise
                logger.warning("Gemini is busy. Trying the sample %s again in %s s.", path.name, BUSY_WAIT_SECONDS)
                time.sleep(BUSY_WAIT_SECONDS)


def seed_sample_decks(engine: Engine = default_engine) -> None:
    """Store and process every sample PDF that is new or not processed yet. A failure is logged
    and does not stop the other decks: the next start tries the failed deck again."""
    folder = settings.sample_decks_dir
    paths = sample_files(folder)
    if not paths:
        logger.info("No sample decks in %s.", folder)
        return
    failed = 0
    for path in paths:
        try:
            seed_sample(engine, path)
            continue
        except AIError as error:
            logger.error("Could not process the sample %s: %s", path.name, error.message)
        except (NotAPdfError, UnreadablePdfError):
            logger.error("The sample %s is not a readable PDF.", path.name)
        except OperationalError:
            logger.error("Could not reach TiDB to store the sample decks.")
            return
        except (BotoCoreError, ClientError) as error:
            logger.error("Could not reach the S3 bucket to store the sample decks (%s).", type(error).__name__)
            return
        except Exception:  # a background thread: log anything else, instead of losing it
            logger.exception("Could not store the sample %s.", path.name)
        failed += 1
    if failed:
        logger.warning("%s of %s sample decks are not ready. The next start tries them again.", failed, len(paths))
    else:
        logger.info("All %s sample decks are ready.", len(paths))


# ---------- Command line ----------


def list_documents(db: Session) -> None:
    for document in db.scalars(select(Document).order_by(Document.id)).all():
        mark = "SAMPLE" if document.is_sample else "      "
        print(f"{mark}  {document.public_id}  {document.status:<9}  {document.filename}")


def set_sample(db: Session, public_id: str, is_sample: bool) -> int:
    document = db.scalar(select(Document).where(Document.public_id == public_id))
    if document is None:
        print("No document with that id. Run 'python -m app.samples list' to see the ids.")
        return 1
    if is_sample and document.status != "processed":
        print("This deck isn't processed yet. Process it in the web app first.")
        return 1
    if is_sample and not is_stored(document):
        print("This deck's PDF isn't in the S3 bucket yet. Start the backend once, then try again.")
        return 1
    document.is_sample = is_sample
    db.commit()
    print(f"{'Added' if is_sample else 'Removed'} sample: {document.filename}")
    if not is_sample and any(path.name == document.filename for path in sample_files(settings.sample_decks_dir)):
        print(f"This deck is in {settings.sample_decks_dir}: the next start makes it a sample again.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Show, store and mark the demo samples.")
    parser.add_argument("action", choices=["list", "seed", "add", "remove"])
    parser.add_argument("document_id", nargs="?", help="the id from the web address")
    args = parser.parse_args()

    if args.action == "seed":
        logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
        seed_sample_decks(default_engine)
    with Session(default_engine) as db:
        if args.action in ("list", "seed"):
            list_documents(db)
            return 0
        if not args.document_id:
            parser.error("add and remove need a document id")
        return set_sample(db, args.document_id, is_sample=(args.action == "add"))


if __name__ == "__main__":
    sys.exit(main())

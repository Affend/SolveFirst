"""SolveFirst API: the endpoints and the error handlers.

Flow:  POST /documents  ->  POST /documents/{id}/process  ->  GET /documents/{id}/problems
The web app also loads slide images from GET /documents/{id}/pages/{n}/image,
and the demo samples from GET /samples. A signed-in user lists their decks with
GET /me/documents and removes one with DELETE /me/documents/{id}.

{id} is a document's random public id (e.g. "x7Qk2bE9..."), never the internal number,
so nobody can list other people's uploads by counting.

The endpoints are plain `def` (not `async def`) on purpose: PyMuPDF, PyMySQL and the
Gemini call are all blocking, and FastAPI runs plain `def` endpoints in a thread pool.
"""

import hashlib
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy import func, inspect, select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, selectinload

from app.auth import CurrentUser, optional_user, require_user
from app.config import settings
from app.database import Base, engine, get_db
from app.gemini import GeminiError, extract_problems
from app.models import (
    Document,
    Page,
    Problem,
    Step,
    UserDocument,
    link_first_uploaders,
    upgrade_old_tables,
    utc_now,
)
from app.pdf_store import cached_pdf_path, copy_old_pdfs_to_bucket, delete_pdf, is_stored, save_pdf
from app.pdf_text import (
    NotAPdfError,
    PageNotFoundError,
    UnreadablePdfError,
    extract_page_texts,
    render_page_png,
)
from app.quote_check import check_quote
from app.schemas import (
    ExtractionResult,
    ExtractionWithAiExamples,
    MeOut,
    MyDocumentOut,
    ProblemOut,
    ProblemsResponse,
    SampleOut,
    UploadResponse,
)

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("solvefirst")

NO_PROBLEMS_MESSAGE = (
    "No example problems were found in these slides. "
    "SolveFirst only shows problems that already appear in the deck."
)
# The longest a processing can take: the main model and the fallback model can each wait
# GEMINI_TIMEOUT_SECONDS, plus time to read the PDF and save the result. A start older than this
# is from a server that stopped while it was processing, so the deck is not processing any more.
MAX_PROCESSING_TIME = timedelta(seconds=2 * settings.gemini_timeout_seconds + 120)

NO_PROBLEMS_WITH_AI_EXAMPLES_MESSAGE = (
    "No example problems or practice examples were found in these slides. "
    "SolveFirst only writes practice examples for slides that teach a concept or a method."
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs once when the server starts: make the uploads folder and the database tables."""
    settings.upload_dir.mkdir(exist_ok=True)
    try:
        had_user_documents = inspect(engine).has_table(UserDocument.__tablename__)
        Base.metadata.create_all(engine)  # only creates tables that do not exist yet
        upgrade_old_tables(engine)  # adds columns introduced after the tables were created
        if not had_user_documents:
            link_first_uploaders(engine)  # decks uploaded before accounts had their own list
        logger.info("Database tables are ready.")
        copy_old_pdfs_to_bucket(engine)  # PDFs that so far exist only in TiDB or in uploads/
    except OperationalError:
        # Start anyway so /docs still opens; endpoints will answer 503 until TiDB is back.
        logger.error("Could not reach TiDB at startup. Restart the server once it is reachable.")
    except (BotoCoreError, ClientError) as error:
        logger.error(
            "Could not reach the S3 bucket at startup (%s). Old PDFs were not copied into it.",
            type(error).__name__,
        )
    yield


app = FastAPI(
    title="SolveFirst API",
    description="Upload lecture slides as a PDF and get their example problems explained step by step.",
    version="0.3.0",
    lifespan=lifespan,
)

# Uploads may be a little bigger than the PDF itself (the form adds a few headers).
MAX_REQUEST_BYTES = settings.max_upload_mb * 1024 * 1024 + 1024 * 1024


@app.middleware("http")
async def reject_oversized_uploads(request: Request, call_next):
    """Answer 413 at once when an upload declares a size over the limit, before reading it.

    The upload endpoint checks the real size again after reading, in case the declared size
    was missing or wrong. This middleware is added before CORS on purpose: middleware added
    later wraps the earlier ones, so CORS also wraps this answer and the browser can read it.
    """
    declared_size = request.headers.get("content-length", "")
    if request.method == "POST" and request.url.path == "/documents" and declared_size.isdigit():
        if int(declared_size) > MAX_REQUEST_BYTES:
            return JSONResponse(
                status_code=413, content={"detail": f"File is larger than {settings.max_upload_mb} MB."}
            )
    return await call_next(request)


# CORS: browsers block a page on one address (the React app on port 5173) from calling an
# API on another address (port 8000) unless the API allows it. We allow only our frontend.
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.frontend_origins),
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)


# ---------- Error handlers: turn internal errors into clear JSON answers ----------


@app.exception_handler(OperationalError)
async def database_unreachable(request: Request, exc: OperationalError):
    # Log only the error type: driver messages contain the database host name.
    logger.error("Database error (%s).", type(exc.orig).__name__)
    return JSONResponse(
        status_code=503,
        content={"detail": "Database is unreachable. Check your internet connection and the TiDB settings in .env."},
    )


@app.exception_handler(BotoCoreError)
@app.exception_handler(ClientError)
async def storage_unreachable(request: Request, exc: Exception):
    # Log only the error type: messages can contain the bucket address.
    logger.error("S3 storage error (%s).", type(exc).__name__)
    return JSONResponse(
        status_code=503,
        content={"detail": "File storage is unreachable. Check the S3 settings in .env."},
    )


@app.exception_handler(GeminiError)
async def gemini_failed(request: Request, exc: GeminiError):
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


# ---------- Helpers ----------


def get_document_or_404(db: Session, document_id: str) -> Document:
    """Load a document (by its public id) with its problems and steps, or answer 404."""
    query = (
        select(Document)
        .where(Document.public_id == document_id)
        .options(selectinload(Document.problems).selectinload(Problem.steps))
    )
    document = db.scalar(query)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


def stored_pdf_path(document: Document) -> Path:
    """The uploaded PDF on disk (downloaded from the bucket if needed), or answer 410 if it is lost."""
    path = cached_pdf_path(document)
    if path is None:
        raise HTTPException(status_code=410, detail="The stored PDF file is missing. Upload the file again.")
    return path


def add_to_my_documents(db: Session, user: CurrentUser, document: Document) -> bool:
    """Put a deck in the user's "My study guides". Returns False when it is there already."""
    linked = db.scalar(
        select(UserDocument.id).where(UserDocument.user_id == user.id, UserDocument.document_id == document.id)
    )
    if linked is not None:
        return False
    db.add(UserDocument(user_id=user.id, document_id=document.id))
    return True


def processing_since(document: Document) -> datetime | None:
    """When the processing that runs now started (UTC, with time zone), or None when none runs."""
    started = document.processing_started_at
    if started is None or utc_now() - started > MAX_PROCESSING_TIME:
        return None
    return started.replace(tzinfo=timezone.utc)


def end_processing(db: Session, document_id: str, started_at: datetime) -> None:
    """Clear the processing start of a failed processing, unless a newer one has started since."""
    try:
        db.execute(
            update(Document)
            .where(Document.public_id == document_id, Document.processing_started_at == started_at)
            .values(processing_started_at=None)
        )
        db.commit()
    except OperationalError:
        # The deck then shows as processing until MAX_PROCESSING_TIME has passed.
        logger.error("Could not clear the processing start of a document.")


def upload_response(document: Document, already_uploaded: bool) -> UploadResponse:
    pages_with_text = sum(1 for page in document.pages if page.text.strip())
    warning = None
    if pages_with_text == 0:
        warning = "No text could be extracted (is this a scanned PDF?). Quotes cannot be verified."
    return UploadResponse(
        document_id=document.public_id,
        filename=document.filename,
        page_count=document.page_count,
        pages_with_text=pages_with_text,
        status=document.status,
        already_uploaded=already_uploaded,
        warning=warning,
    )


def problems_response(document: Document, cached: bool) -> ProblemsResponse:
    return ProblemsResponse(
        document_id=document.public_id,
        filename=document.filename,
        page_count=document.page_count,
        model_name=document.model_name,
        is_sample=document.is_sample,
        cached=cached,
        ai_examples=document.ai_examples,
        message=document.message or "",
        problems=[ProblemOut.model_validate(problem) for problem in document.problems],
        processing_started_at=processing_since(document),
    )


def build_problem_rows(extraction: ExtractionResult, page_texts: list[str]) -> list[Problem]:
    """Turn Gemini's answer into database rows, running the quote check on every step.

    The examples from the slides come first, then the AI practice examples, if any."""
    extracted_problems = [(problem, False) for problem in extraction.problems]
    if isinstance(extraction, ExtractionWithAiExamples):
        extracted_problems += [(problem, True) for problem in extraction.ai_examples]
    problems = []
    for position, (extracted, ai_generated) in enumerate(extracted_problems, start=1):
        page_is_valid = 1 <= extracted.page_number <= len(page_texts)
        problem = Problem(
            position=position,
            title=extracted.title[:255],
            page_number=extracted.page_number if page_is_valid else None,
            given=extracted.given,
            asked=extracted.asked,
            concept=extracted.concept,
            final_answer=extracted.final_answer or None,
            ai_generated=ai_generated,
        )
        for step_number, step in enumerate(extracted.steps, start=1):
            problem.steps.append(
                Step(
                    step_number=step_number,
                    text=step.text,
                    formula=step.formula or None,
                    work="\n".join(step.work) or None,  # one LaTeX line per text line
                    result=step.result or None,
                    reason=step.reason,
                    page_number=step.page_number,
                    source_quote=step.source_quote,
                    # Two separate facts: Gemini's own label, and whether our check found the quote.
                    # No step of an AI practice example is in the slides, whatever Gemini says.
                    ai_derived=step.ai_derived or ai_generated,
                    quote_verified=check_quote(step.source_quote, step.page_number, page_texts),
                )
            )
        problems.append(problem)
    return problems


def processed_message(problems: list[Problem], ai_examples: bool) -> str:
    """The short summary saved with a result, e.g. "Found 3 example problem(s)."."""
    if not problems:
        return NO_PROBLEMS_WITH_AI_EXAMPLES_MESSAGE if ai_examples else NO_PROBLEMS_MESSAGE
    generated = sum(problem.ai_generated for problem in problems)
    message = f"Found {len(problems) - generated} example problem(s)."
    if ai_examples:
        message += f" Added {generated} AI practice example(s)."
    return message


# ---------- Endpoints ----------


@app.get("/", include_in_schema=False)
def root():
    """Opening the server address in a browser goes straight to the interactive docs."""
    return RedirectResponse("/docs")


@app.get("/health", include_in_schema=False)
def health():
    """Used by the hosting platform to check that the server is up. Does not touch TiDB."""
    return {"status": "ok"}


@app.get("/me", response_model=MeOut, tags=["account"])
def read_me(user: CurrentUser = Depends(require_user)):
    """The signed-in user, read from the access token in the Authorization header."""
    return MeOut(id=user.id, email=user.email, name=user.name)


@app.get("/me/documents", response_model=list[MyDocumentOut], tags=["account"])
def list_my_documents(user: CurrentUser = Depends(require_user), db: Session = Depends(get_db)):
    """The decks the signed-in user uploaded, newest first.

    Identical files share one stored document, so a deck shows up in the list of every user
    who uploaded it while signed in, with its result if someone already processed it."""
    problem_count = (
        select(func.count(Problem.id)).where(Problem.document_id == Document.id).scalar_subquery()
    )
    rows = db.execute(
        select(Document, UserDocument.added_at, problem_count)
        .join(UserDocument, UserDocument.document_id == Document.id)
        .where(UserDocument.user_id == user.id)
        .order_by(UserDocument.added_at.desc(), UserDocument.id.desc())
    ).all()
    return [
        MyDocumentOut(
            document_id=document.public_id,
            filename=document.filename,
            page_count=document.page_count,
            status=document.status,
            problem_count=count,
            added_at=added_at,
            processing_started_at=processing_since(document),
        )
        for document, added_at, count in rows
    ]


@app.delete("/me/documents/{document_id}", status_code=204, tags=["account"])
def delete_my_document(document_id: str, user: CurrentUser = Depends(require_user),
                       db: Session = Depends(get_db)):
    """Remove a deck from the signed-in user's "My study guides".

    Identical files share one stored document. When no other account has the deck in its list,
    the document goes too: its pages, problems, steps and the PDF in the bucket. Samples stay,
    because the demo needs them."""
    # Lock the row, so a second delete of the same deck waits for this one to finish.
    document = db.scalar(select(Document).where(Document.public_id == document_id).with_for_update())
    link = None
    if document is not None:
        link = db.scalar(
            select(UserDocument).where(UserDocument.user_id == user.id, UserDocument.document_id == document.id)
        )
    if link is None:  # also when the deck exists but is not in this user's list
        raise HTTPException(status_code=404, detail="This study guide is not in your list.")

    db.delete(link)
    if document.uploaded_by == user.id:
        document.uploaded_by = None  # keep no record of who uploaded a deck they removed
    others = db.scalar(
        select(func.count(UserDocument.id)).where(
            UserDocument.document_id == document.id, UserDocument.user_id != user.id
        )
    )
    delete_document = others == 0 and not document.is_sample
    if delete_document:
        db.delete(document)  # pages, problems, steps and old PDF pieces go with it
    db.commit()

    # Remove the file only after the commit: if the commit fails, the document keeps its PDF.
    # A new upload of the same file may have made a new document meanwhile: then keep the file.
    if delete_document:
        reused = db.scalar(select(Document.id).where(Document.file_sha256 == document.file_sha256))
        if reused is None:
            delete_pdf(document)
    logger.info("Document %s removed by %s%s.", document.id, user.id, " and deleted" if delete_document else "")
    return Response(status_code=204)


@app.get("/samples", response_model=list[SampleOut], tags=["samples"])
def list_samples(db: Session = Depends(get_db)):
    """The demo samples: decks processed earlier whose stored results open without an AI call.

    Besides GET /me/documents (a user's own uploads), this is the only list of documents the
    API offers. Other uploads are reachable only by someone who has their (random) link.
    """
    samples = db.scalars(
        select(Document)
        .where(Document.is_sample, Document.status == "processed")
        .options(selectinload(Document.problems))
        .order_by(Document.filename)
    ).all()
    return [
        SampleOut(
            document_id=document.public_id,
            filename=document.filename,
            page_count=document.page_count,
            problem_count=len(document.problems),
            model_name=document.model_name,
        )
        for document in samples
    ]


@app.post("/documents", response_model=UploadResponse, tags=["documents"])
def upload_document(file: UploadFile = File(..., description="A lecture slide deck as a PDF"),
                    db: Session = Depends(get_db),
                    user: CurrentUser | None = Depends(optional_user)):
    """Upload a PDF: the file goes to the S3 bucket, its per-page text to TiDB.

    Guests may upload. For a signed-in user, the deck is added to their "My study guides",
    also when the same file was uploaded before (by them or by someone else)."""
    filename = file.filename or "slides.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=415, detail="Only PDF files are supported.")

    max_bytes = settings.max_upload_mb * 1024 * 1024
    pdf_bytes = file.file.read(max_bytes + 1)  # read one byte more than allowed to detect "too big"
    if len(pdf_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File is larger than {settings.max_upload_mb} MB.")

    try:
        page_texts = extract_page_texts(pdf_bytes)
    except NotAPdfError:
        raise HTTPException(status_code=415, detail="Only PDF files are supported.")
    except UnreadablePdfError:
        raise HTTPException(
            status_code=400, detail="This PDF could not be opened (password-protected, damaged, or empty)."
        )

    # The file's SHA-256 fingerprint names the object in the bucket and the cached file in
    # uploads/, so identical uploads share one file.
    sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    stored_path = f"uploads/{sha256}.pdf"

    existing = db.scalar(select(Document).where(Document.file_sha256 == sha256))
    if existing is not None:
        changed = False
        if not is_stored(existing):  # the object was lost: the new upload replaces it
            save_pdf(sha256, pdf_bytes)
        # Record the first signed-in uploader of a guest's upload. Samples stay ownerless.
        if user and existing.uploaded_by is None and not existing.is_sample:
            existing.uploaded_by = user.id
            changed = True
        if user and add_to_my_documents(db, user, existing):
            changed = True
        if changed:
            db.commit()
        return upload_response(existing, already_uploaded=True)

    document = Document(
        filename=filename[:255],
        stored_path=stored_path,
        file_sha256=sha256,
        page_count=len(page_texts),
        status="uploaded",
        uploaded_by=user.id if user else None,
    )
    document.pages = [Page(page_number=number, text=text) for number, text in enumerate(page_texts, start=1)]
    # Upload before the database commit: a document row never points to a missing file. If the
    # commit fails, the object stays in the bucket, and the next upload of the file reuses it.
    save_pdf(sha256, pdf_bytes)
    db.add(document)
    if user:
        db.flush()  # gives the document its internal id for the link below
        add_to_my_documents(db, user, document)
    db.commit()  # document and pages are saved together, or not at all
    logger.info(
        "Document %s uploaded by %s: %s pages.", document.id, user.id if user else "a guest", document.page_count
    )
    return upload_response(document, already_uploaded=False)


@app.post("/documents/{document_id}/process", response_model=ProblemsResponse, tags=["documents"])
def process_document(
    document_id: str,
    force: bool = Query(
        False,
        description="Find the problems again even if this deck was already processed "
        "(for example with a newer GEMINI_MODEL). Replaces the stored result and uses Gemini quota.",
    ),
    model: Literal["default", "lite"] = Query(
        "default",
        description="default: GEMINI_MODEL, with GEMINI_FALLBACK_MODEL as backup when it is busy. "
        "lite: GEMINI_FALLBACK_MODEL only.",
    ),
    ai_examples: bool = Query(
        False,
        description="Also write new practice examples, each based on one slide. A deck processed "
        "without them is processed again (this uses Gemini quota).",
    ),
    db: Session = Depends(get_db),
    user: CurrentUser | None = Depends(optional_user),
):
    """Find the example problems in the slides with Gemini. Runs Gemini only once per document,
    unless force=true, or ai_examples=true for a result that has no AI practice examples."""
    document = get_document_or_404(db, document_id)

    # Cache: a processed document is answered from TiDB, without calling Gemini again. A result
    # with AI practice examples also answers a request without them: the examples are labeled.
    # Samples can't be re-processed, so they are answered as they are.
    lacks_ai_examples = ai_examples and not document.ai_examples
    if document.status == "processed" and not force and (not lacks_ai_examples or document.is_sample):
        return problems_response(document, cached=True)

    # Samples are fixed demo results: nobody may overwrite them or spend quota on them.
    if document.is_sample:
        raise HTTPException(status_code=409, detail="Samples are stored results and can't be re-processed.")

    use_lite = model == "lite"
    if use_lite and not settings.gemini_fallback_model:
        raise HTTPException(
            status_code=400, detail="Flash-Lite isn't available on this server. Choose the default model."
        )

    page_texts = [page.text for page in document.pages]
    pdf_bytes = stored_pdf_path(document).read_bytes()

    # Save when the processing starts, so other tabs and a reloaded page show it with the same
    # timer. The lock makes a second request wait here, and then find this processing running.
    document = db.scalar(
        select(Document)
        .where(Document.public_id == document_id)
        .with_for_update()
        .execution_options(populate_existing=True)  # read the row again, not the copy from above
    )
    if processing_since(document) is not None:
        db.rollback()
        raise HTTPException(status_code=409, detail="This deck is already being processed. Wait for it to finish.")
    started_at = utc_now().replace(microsecond=0)  # DATETIME keeps whole seconds
    document.processing_started_at = started_at
    db.commit()

    # Gemini can take a minute. Give the database connection back to the pool while we wait.
    db.close()
    try:
        # Raises GeminiError on failure. model_used is GEMINI_FALLBACK_MODEL if the main model was busy.
        extraction, model_used = extract_problems(
            pdf_bytes, page_texts, use_lite=use_lite, ai_examples=ai_examples
        )
        problems = build_problem_rows(extraction, page_texts)
    except Exception:
        end_processing(db, document_id, started_at)
        raise

    # Lock the document row and check again, in case a second click processed it meanwhile.
    # With force=true (or a result without the AI practice examples asked for) we save anyway:
    # the new result replaces the old one. If Gemini failed above, we never get here, so the old
    # result stays untouched.
    document = db.scalar(select(Document).where(Document.public_id == document_id).with_for_update())
    if document is None:  # its last owner removed the deck while Gemini was working
        raise HTTPException(status_code=404, detail="This deck was deleted while it was being processed.")
    if document.processing_started_at == started_at:
        document.processing_started_at = None  # this processing ends here
    if document.status != "processed" or force or (ai_examples and not document.ai_examples):
        document.problems = problems  # old problems (and their steps) are deleted
        document.status = "processed"
        document.ai_examples = ai_examples
        document.message = processed_message(problems, ai_examples)
        document.model_name = model_used  # shown as "Found with …" on the problem list
        document.processed_at = utc_now()
        db.commit()  # all problems and steps are saved together, or not at all
        step_count = sum(len(p.steps) for p in problems)
        verified = sum(s.quote_verified for p in problems for s in p.steps)
        ai_derived = sum(s.ai_derived for p in problems for s in p.steps)
        ai_generated = sum(p.ai_generated for p in problems)
        logger.info(
            "Document %s processed for %s with %s: %s problems (%s AI practice examples), %s steps, "
            "%s quotes verified, %s AI-derived.",
            document.id, user.id if user else "a guest", model_used, len(problems), ai_generated, step_count,
            verified, ai_derived,
        )
        return problems_response(document, cached=False)

    db.commit()  # someone else saved first: release the lock and return their result
    return problems_response(get_document_or_404(db, document_id), cached=True)


@app.get("/documents/{document_id}/problems", response_model=ProblemsResponse, tags=["documents"])
def get_problems(document_id: str, db: Session = Depends(get_db)):
    """Return the stored problems and steps of a processed document."""
    document = get_document_or_404(db, document_id)
    if document.status != "processed":
        raise HTTPException(
            status_code=409,
            detail=f"Not processed yet. Call POST /documents/{document_id}/process first.",
        )
    return problems_response(document, cached=True)


@app.get(
    "/documents/{document_id}/pages/{page_number}/image",
    tags=["documents"],
    response_class=Response,
    responses={200: {"content": {"image/png": {}}, "description": "The page as a PNG image"}},
)
def get_page_image(document_id: str, page_number: int, db: Session = Depends(get_db)):
    """Return one page of the uploaded PDF as a PNG image, to show the slide beside a step."""
    document = db.scalar(select(Document).where(Document.public_id == document_id))
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    try:
        png = render_page_png(stored_pdf_path(document), page_number)
    except PageNotFoundError:
        raise HTTPException(status_code=404, detail=f"This deck has no page {page_number}.")
    # A stored PDF never changes (its file name is its fingerprint), so browsers may keep the image.
    return Response(content=png, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})

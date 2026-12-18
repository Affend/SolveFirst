"""Turn Gemini's answer into stored problems, and keep track of a processing that runs.

POST /documents/{id}/process (app/main.py) and the sample decks (app/samples.py) both use this.
"""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Document, Problem, Step, utc_now
from app.quote_check import check_quote
from app.schemas import ExtractionResult, ExtractionWithAiExamples

logger = logging.getLogger("solvefirst")

NO_PROBLEMS_MESSAGE = (
    "No example problems were found in these slides. "
    "SolveFirst only shows problems that already appear in the deck."
)
NO_PROBLEMS_WITH_AI_EXAMPLES_MESSAGE = (
    "No example problems or practice examples were found in these slides. "
    "SolveFirst only writes practice examples for slides that teach a concept or a method."
)

# The longest a processing can take: two calls can each wait their timeout (the Gemini main
# and fallback models, or an OpenAI-compatible call and its one retry), plus time to read the
# PDF and save the result. A start older than this is from a server that stopped while it was
# processing, so the deck is not processing any more.
MAX_PROCESSING_TIME = timedelta(
    seconds=2 * max(settings.gemini_timeout_seconds, settings.openai_compat_timeout_seconds) + 120
)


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


def save_result(document: Document, problems: list[Problem], ai_examples: bool, model_used: str) -> None:
    """Put a new result on the document. The old problems (and their steps) are deleted.
    The caller commits."""
    document.problems = problems
    document.status = "processed"
    document.ai_examples = ai_examples
    document.message = processed_message(problems, ai_examples)
    document.model_name = model_used  # shown as "Found with …" on the problem list
    document.processed_at = utc_now()


def log_result(document: Document, problems: list[Problem], model_used: str, for_whom: str) -> None:
    step_count = sum(len(p.steps) for p in problems)
    verified = sum(s.quote_verified for p in problems for s in p.steps)
    ai_derived = sum(s.ai_derived for p in problems for s in p.steps)
    ai_generated = sum(p.ai_generated for p in problems)
    logger.info(
        "Document %s processed for %s with %s: %s problems (%s AI practice examples), %s steps, "
        "%s quotes verified, %s AI-derived.",
        document.id, for_whom, model_used, len(problems), ai_generated, step_count, verified, ai_derived,
    )

"""The one Gemini call: send the slides, get back the example problems as JSON.

We use the Interactions API (client.interactions.create), which Google's docs recommend
for new projects, and the same API that test_gemini.py uses.
"""

import base64
import logging
import re

from google import genai
from google.genai import types
from pydantic import ValidationError

from app.ai_errors import AIAuthError, AIBusyError, AIError, AIQuotaError, AITimeoutError
from app.config import settings
from app.prompt import build_instruction, build_page_text
from app.schemas import ExtractionResult, ExtractionWithAiExamples

logger = logging.getLogger("solvefirst.gemini")

UNEXPECTED_MESSAGE = "Gemini returned an unexpected response. Please try again."

client = genai.Client(
    api_key=settings.gemini_api_key,
    http_options=types.HttpOptions(
        retry_options=types.HttpRetryOptions(
            # Every attempt counts against the free-tier daily limit (20 requests per day),
            # so try at most twice: the original request plus one retry.
            attempts=2,
            # Retry only when Google is overloaded or slow. Never retry 429 (quota):
            # retrying cannot help, and the student gets the real wait time instead.
            http_status_codes=[408, 500, 502, 503, 504],
        )
    ),
)


def quota_message(error_text: str) -> str:
    """Build a clear 429 message from Google's error text, including how long to wait.

    Google's text looks like: "... (limit: 20 requests per day on Free Tier).
    Please retry in 15h6m4s or upgrade your tier ..."
    """
    message = "Gemini quota exceeded."
    limit = re.search(r"limit: ([^)]+)\)", error_text)
    if limit:
        message += f" Limit: {limit.group(1)}."
    wait = re.search(r"retry in ([0-9hms.]+)", error_text)
    if wait:
        message += f" Try again in {wait.group(1).rstrip('.')}."
    else:
        message += " Wait a minute and try again."
    return message


def _translate_error(exc: Exception) -> AIError:
    """Map an SDK exception to one of our AIError types, using only its status code and type."""
    status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
    is_timeout = (
        isinstance(exc, TimeoutError)
        or "Timeout" in type(exc).__name__
        or isinstance(exc.__cause__, TimeoutError)
    )
    if is_timeout:
        return AITimeoutError("Gemini took too long to respond. Please try again.")
    if status == 429:
        return AIQuotaError(quota_message(str(exc)))
    if status in (500, 503):
        return AIBusyError("Gemini is overloaded right now (a problem on Google's side). Try again in a minute.")
    if status in (401, 403) or (status == 400 and "api key" in str(exc).lower()):
        return AIAuthError("Gemini rejected the API key. Check GEMINI_API_KEY in .env.")
    return AIError(UNEXPECTED_MESSAGE)


def extra_options(thinking_level: str | None) -> dict:
    """Optional settings for one Gemini call, sent only when they are set in .env.

    The thinking level tells the model how much to reason before answering. Lite models
    (e.g. gemini-3.5-flash-lite) skip most formulas at their default level, but write them
    out at "high". None means: send nothing and use the model's default.
    """
    if thinking_level:
        return {"generation_config": {"thinking_level": thinking_level}}
    return {}


def extract_problems(
    pdf_bytes: bytes, page_texts: list[str], use_lite: bool = False, ai_examples: bool = False
) -> tuple[ExtractionResult, str]:
    """Send the PDF and its page text to Gemini. Returns the problems and the model that found them.

    ai_examples=True also asks for new practice examples, each based on one slide. The result is
    then an ExtractionWithAiExamples.

    If GEMINI_MODEL is overloaded (500/503) or out of quota (429) and GEMINI_FALLBACK_MODEL is
    set, the same request goes once to the fallback model. A timeout does not switch models:
    the student has already waited GEMINI_TIMEOUT_SECONDS by then.

    use_lite=True sends the request straight to GEMINI_FALLBACK_MODEL, with no second try.
    The caller checks first that a fallback model is set.
    """
    if use_lite:
        lite = settings.gemini_fallback_model
        if not lite:
            raise ValueError("use_lite needs GEMINI_FALLBACK_MODEL")
        return _ask_model(lite, settings.gemini_fallback_thinking_level, pdf_bytes, page_texts, ai_examples), lite

    model = settings.gemini_model
    try:
        return _ask_model(model, settings.gemini_thinking_level, pdf_bytes, page_texts, ai_examples), model
    except (AIBusyError, AIQuotaError):
        fallback = settings.gemini_fallback_model
        if not fallback or fallback == model:
            raise
        logger.warning("%s is overloaded or out of quota; trying the fallback model %s.", model, fallback)
    return (
        _ask_model(fallback, settings.gemini_fallback_thinking_level, pdf_bytes, page_texts, ai_examples),
        fallback,
    )


def _ask_model(
    model: str, thinking_level: str | None, pdf_bytes: bytes, page_texts: list[str], ai_examples: bool
) -> ExtractionResult:
    """One request to one model (the client retries once on overload). Raises AIError."""
    schema = ExtractionWithAiExamples if ai_examples else ExtractionResult
    instruction = build_instruction(has_pdf=True, ai_examples=ai_examples)
    try:
        interaction = client.interactions.create(
            model=model,
            input=[
                {
                    # The PDF itself, so Gemini also sees equations, tables and diagrams.
                    "type": "document",
                    "data": base64.b64encode(pdf_bytes).decode("ascii"),
                    "mime_type": "application/pdf",
                },
                {"type": "text", "text": instruction + "\n\n" + build_page_text(page_texts)},
            ],
            # Structured output: Gemini must answer with JSON that matches our Pydantic schema.
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": schema.model_json_schema(),
            },
            # Do not keep the student's slides on Google's servers; we never continue the chat.
            store=False,
            timeout=settings.gemini_timeout_seconds,
            **extra_options(thinking_level),
        )
    except Exception as exc:
        # Log only the model, error type and status code, never the request or any key.
        logger.error(
            "Gemini call to %s failed (%s, status %s).", model, type(exc).__name__, getattr(exc, "status_code", None)
        )
        raise _translate_error(exc) from exc

    try:
        return schema.model_validate_json(interaction.output_text or "")
    except ValidationError as exc:
        logger.error("%s's answer did not match the schema (%s errors).", model, exc.error_count())
        raise AIError(UNEXPECTED_MESSAGE) from exc

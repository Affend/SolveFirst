"""The call to an OpenAI-compatible endpoint: send the slides, get back the example problems as JSON.

Each provider in OPENAI_COMPAT_PROVIDERS (see app/config.py) has its own base URL, key and
models. We use Chat Completions, the API that OpenAI-compatible servers (OpenRouter, Groq,
Ollama, vLLM, LM Studio, ...) all offer.

By default the PDF is attached as a "file" content part, next to the page text, so the model
also sees the diagrams. Many local servers (Ollama, vLLM, LM Studio) cannot read a PDF: for them,
set OPENAI_COMPAT_<NAME>_SEND_PDF=false and the model gets only the page text.

The answer is streamed. A proxy in front of the endpoint (Cloudflare closes a request with a 524
after 100 seconds without a response) then gets the response at once and the text as the model
writes it, so a slow model is not cut off.
"""

import base64
import json
import logging
import re
import time

import openai
from pydantic import ValidationError

from app.ai_errors import AIAuthError, AIBusyError, AIError, AIQuotaError, AITimeoutError
from app.config import OpenAICompatProvider, settings
from app.prompt import build_instruction, build_page_text
from app.schemas import ExtractionResult, ExtractionWithAiExamples

logger = logging.getLogger("solvefirst.openai_compat")

# The OpenAI SDK refuses an empty key. A local server (Ollama, vLLM) ignores the key we send.
NO_KEY = "not-needed"

_clients: dict[str, openai.OpenAI] = {}


def client_for(provider: OpenAICompatProvider) -> openai.OpenAI:
    """One client per provider, made on first use."""
    if provider.name not in _clients:
        _clients[provider.name] = openai.OpenAI(
            base_url=provider.base_url,
            api_key=provider.api_key or NO_KEY,
            timeout=settings.openai_compat_timeout_seconds,
            # The original request plus one retry, like the Gemini client. The SDK retries
            # connection errors, timeouts, 408, 409, 429 and 5xx, and waits as the server asks.
            max_retries=1,
        )
    return _clients[provider.name]


def find_provider(name: str) -> OpenAICompatProvider | None:
    return next((provider for provider in settings.openai_compat_providers if provider.name == name), None)


def _translate_error(exc: Exception, provider: OpenAICompatProvider, model: str) -> AIError:
    """Map an SDK exception to one of our AIError types, using only its type and status code."""
    label = provider.label
    if isinstance(exc, openai.APITimeoutError):
        return AITimeoutError(f"{label} took too long to respond. Please try again.")
    if isinstance(exc, openai.APIConnectionError):
        return AIBusyError(f"{label} can't be reached right now. Try again in a minute.")
    status = getattr(exc, "status_code", None)
    if status == 429:
        return AIQuotaError(f"{label} rate limit or quota exceeded. Wait a minute and try again.")
    if status in (401, 403):
        return AIAuthError(f"{label} rejected the API key. Check {provider.env_prefix}API_KEY in .env.")
    if status == 404:
        return AIError(f"{label} doesn't know the model {model}. Check {provider.env_prefix}MODELS in .env.")
    if status in (400, 422):
        # The usual cause: the model does not accept JSON schema output or a PDF file.
        return AIError(
            f"{label} refused the request for {model}. The model may not support JSON schema output "
            f"or PDF input: check {provider.env_prefix}JSON_MODE and {provider.env_prefix}SEND_PDF."
        )
    if isinstance(status, int) and status >= 500:
        return AIBusyError(f"{label} is overloaded or failing right now. Try again in a minute.")
    return AIError(f"{label} returned an unexpected response. Please try again.")


def _json_text(answer: str) -> str:
    """The JSON of an answer. Some models wrap it in a ```json code fence even in JSON mode."""
    fenced = re.fullmatch(r"\s*```(?:json)?\s*(.*?)\s*```\s*", answer, re.DOTALL)
    return fenced.group(1) if fenced else answer


def build_request(
    provider: OpenAICompatProvider, model: str, pdf_bytes: bytes, page_texts: list[str], ai_examples: bool
) -> dict:
    """The keyword arguments of the chat.completions.create call."""
    schema = ExtractionWithAiExamples if ai_examples else ExtractionResult
    json_schema = schema.model_json_schema()
    text = build_instruction(has_pdf=provider.send_pdf, ai_examples=ai_examples)
    if provider.json_mode == "json_object":
        # json_object only promises valid JSON, so the model must read the shape from the prompt.
        text += "\nAnswer with one JSON object that matches this JSON schema:\n" + json.dumps(json_schema)
        response_format: dict = {"type": "json_object"}
    else:
        # strict=False: OpenAI's strict mode needs every field required, which our schema is not.
        response_format = {
            "type": "json_schema",
            "json_schema": {"name": schema.__name__, "schema": json_schema, "strict": False},
        }

    content: list[dict] = []
    if provider.send_pdf:
        pdf_data = base64.b64encode(pdf_bytes).decode("ascii")
        content.append(
            {"type": "file", "file": {"filename": "slides.pdf", "file_data": f"data:application/pdf;base64,{pdf_data}"}}
        )
    content.append({"type": "text", "text": text + "\n\n" + build_page_text(page_texts)})

    request = {
        "model": model,
        "messages": [{"role": "user", "content": content}],
        "response_format": response_format,
    }
    if provider.reasoning_effort:
        request["reasoning_effort"] = provider.reasoning_effort
    return request


def _stream_answer(provider: OpenAICompatProvider, request: dict) -> tuple[str, str | None]:
    """Send the request as a stream and join the text. Returns the answer and its finish reason.

    The client timeout limits only the wait for each piece of a stream, so the whole answer gets
    its own limit here: OPENAI_COMPAT_TIMEOUT_SECONDS from the start of the request.
    """
    deadline = time.monotonic() + settings.openai_compat_timeout_seconds
    parts: list[str] = []
    finish_reason = None
    with client_for(provider).chat.completions.create(**request, stream=True) as stream:
        for chunk in stream:
            if time.monotonic() > deadline:
                raise AITimeoutError(f"{provider.label} took too long to respond. Please try again.")
            # The last chunk can have no choices (it carries only the token usage).
            choice = chunk.choices[0] if chunk.choices else None
            if choice is None:
                continue
            if choice.delta is not None and choice.delta.content:
                parts.append(choice.delta.content)
            if choice.finish_reason:
                finish_reason = choice.finish_reason
    return "".join(parts), finish_reason


def extract_problems(
    provider: OpenAICompatProvider, model: str, pdf_bytes: bytes, page_texts: list[str], ai_examples: bool = False
) -> ExtractionResult:
    """One request to one model of one provider (the client retries once). Raises AIError."""
    schema = ExtractionWithAiExamples if ai_examples else ExtractionResult
    request = build_request(provider, model, pdf_bytes, page_texts, ai_examples)
    try:
        answer, finish_reason = _stream_answer(provider, request)
    except AITimeoutError:
        logger.error(
            "%s call to %s took longer than %s seconds.",
            provider.name,
            model,
            settings.openai_compat_timeout_seconds,
        )
        raise
    except Exception as exc:
        # Log only the provider, model, error type and status code, never the request or any key.
        logger.error(
            "%s call to %s failed (%s, status %s).",
            provider.name,
            model,
            type(exc).__name__,
            getattr(exc, "status_code", None),
        )
        raise _translate_error(exc, provider, model) from exc

    if finish_reason == "length":
        logger.error("%s's answer was cut off at its output limit.", model)
        raise AIError(f"{model}'s answer was too long and was cut off. Try a model with a larger output limit.")
    try:
        return schema.model_validate_json(_json_text(answer))
    except ValidationError as exc:
        logger.error("%s's answer did not match the schema (%s errors).", model, exc.error_count())
        raise AIError(f"{model} returned an answer SolveFirst can't read. Try again or choose another model.") from exc

"""The models a student can choose, and the one entry point that sends a deck to the chosen model.

Model ids:
  default            GEMINI_MODEL, with GEMINI_FALLBACK_MODEL as backup when it is busy
  lite               GEMINI_FALLBACK_MODEL only (offered when it is set)
  <provider>:<model> a model of an OpenAI-compatible endpoint, e.g. "openrouter:openai/gpt-5-mini"
"""

from dataclasses import dataclass

from app import gemini, openai_compat
from app.config import settings
from app.schemas import ExtractionResult

DEFAULT_MODEL = "default"
LITE_MODEL = "lite"

# The longest name stored in documents.model_name (a String(100) column).
MODEL_NAME_LENGTH = 100


class UnknownModelError(ValueError):
    """The model id is not offered on this server."""


@dataclass(frozen=True)
class ModelChoice:
    id: str
    name: str  # e.g. "Gemini 3.5 Flash" or "openai/gpt-5-mini"
    detail: str  # one line under the name
    note: str  # what happens when it fails
    is_default: bool = False


def display_name(model: str) -> str:
    """A readable name for a Gemini model id: "gemini-3.5-flash-lite" -> "Gemini 3.5 Flash-Lite"."""
    if not model.lower().startswith("gemini-"):
        return model
    words = [word.capitalize() for word in model.split("-")]
    return " ".join(words).replace("Flash Lite", "Flash-Lite")


def available_models() -> list[ModelChoice]:
    """Every model a student can choose on this server, the default first."""
    main = display_name(settings.gemini_model)
    lite_model = settings.gemini_fallback_model
    lite = display_name(lite_model) if lite_model else None
    choices = [
        ModelChoice(
            id=DEFAULT_MODEL,
            name=main,
            detail="Default model for extracting problems and structuring solutions.",
            note=f"If {main} fails, SolveFirst retries with {lite}." if lite else f"{main} runs alone.",
            is_default=True,
        )
    ]
    if lite and lite_model != settings.gemini_model:
        choices.append(
            ModelChoice(
                id=LITE_MODEL,
                name=lite,
                detail=f"Use {lite} to process this PDF directly.",
                note=f"{lite} runs alone. If it fails, try again or choose {main}.",
            )
        )
    for provider in settings.openai_compat_providers:
        reads = "Reads the PDF and its text." if provider.send_pdf else "Reads the text of the slides only."
        for model in provider.models:
            choices.append(
                ModelChoice(
                    id=f"{provider.name}:{model}",
                    name=model,
                    detail=f"{provider.label}. {reads}",
                    note=f"{model} runs alone. If it fails, try again or choose {main}.",
                )
            )
    return choices


def is_available(model_id: str) -> bool:
    return any(choice.id == model_id for choice in available_models())


def extract_problems(
    pdf_bytes: bytes, page_texts: list[str], model: str = DEFAULT_MODEL, ai_examples: bool = False
) -> tuple[ExtractionResult, str]:
    """Find the problems with the chosen model. Returns them and the name of the model that found them.

    Raises UnknownModelError for a model id this server does not offer, and AIError when the call fails.
    """
    if not is_available(model):
        raise UnknownModelError(model)
    if model in (DEFAULT_MODEL, LITE_MODEL):
        return gemini.extract_problems(pdf_bytes, page_texts, use_lite=model == LITE_MODEL, ai_examples=ai_examples)

    provider_name, model_name = model.split(":", 1)
    provider = openai_compat.find_provider(provider_name)
    assert provider is not None  # is_available checked it
    result = openai_compat.extract_problems(provider, model_name, pdf_bytes, page_texts, ai_examples)
    return result, model_name[:MODEL_NAME_LENGTH]

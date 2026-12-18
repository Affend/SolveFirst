"""Reads all settings once, so the rest of the app never touches os.environ.

Locally the values come from .env. On the hosting platform there is no .env: the same
names are set as environment variables in the platform's dashboard.

Secret values are never printed or logged: the Settings class has repr=False,
so even print(settings) only shows "<Settings object at ...>".
"""

import os
import re
from dataclasses import dataclass
from pathlib import Path

import certifi
from dotenv import load_dotenv

# The folder that holds app/, .env and certs/. Relative paths are resolved from here,
# so the server works no matter which folder it is started from.
PROJECT_ROOT = Path(__file__).resolve().parent.parent

# Values already set in the shell or by the platform win over .env (load_dotenv does not
# override them). Without a .env file this line simply does nothing.
load_dotenv(PROJECT_ROOT / ".env")


def _required(name: str) -> str:
    """Return a required setting, or stop with a message naming the missing variable."""
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"{name} is missing from .env (see .env.example).")
    return value


# The values Gemini accepts for thinking_level (how much the model reasons before answering).
THINKING_LEVELS = ("minimal", "low", "medium", "high", "xhigh")


def _thinking_level(value: str | None) -> str | None:
    """Optional GEMINI_THINKING_LEVEL. Empty means: send nothing, use the model's own default."""
    if not value or not value.strip():
        return None
    level = value.strip().lower()
    if level not in THINKING_LEVELS:
        raise RuntimeError(
            f"GEMINI_THINKING_LEVEL and GEMINI_FALLBACK_THINKING_LEVEL must be empty or one of: "
            f"{', '.join(THINKING_LEVELS)}."
        )
    return level


def _flag(name: str, default: bool) -> bool:
    """A yes/no setting: true/false, yes/no, 1/0 or on/off. Empty means the default."""
    value = os.getenv(name, "").strip().lower()
    if not value:
        return default
    if value in ("1", "true", "yes", "on"):
        return True
    if value in ("0", "false", "no", "off"):
        return False
    raise RuntimeError(f"{name} must be true or false.")


def _positive_int(name: str, default: int) -> int:
    """A whole number above 0. Empty means the default."""
    value = os.getenv(name, "").strip()
    if not value:
        return default
    if not value.isdigit() or int(value) == 0:
        raise RuntimeError(f"{name} must be a whole number above 0.")
    return int(value)


def _gotenberg_basic_auth() -> str | None:
    """Optional GOTENBERG_USERNAME and GOTENBERG_PASSWORD, as "username:password".

    Set both for a Gotenberg on another server (compose.gotenberg.yml), which answers 401
    without them. Leave both empty for a Gotenberg on a private network without basic auth.
    """
    username = os.getenv("GOTENBERG_USERNAME", "").strip()
    password = os.getenv("GOTENBERG_PASSWORD", "").strip()
    if bool(username) != bool(password):
        raise RuntimeError("Set both GOTENBERG_USERNAME and GOTENBERG_PASSWORD, or neither.")
    if ":" in username:
        raise RuntimeError("GOTENBERG_USERNAME must not contain a colon.")
    return f"{username}:{password}" if username else None


# How an OpenAI-compatible endpoint is told to answer with JSON:
#   json_schema: response_format type "json_schema" with our schema (OpenAI, OpenRouter, vLLM, Ollama)
#   json_object: response_format type "json_object", and the schema goes into the prompt
JSON_MODES = ("json_schema", "json_object")

# A provider name is used in the model ids ("<name>:<model>") and in its variable names.
_PROVIDER_NAME = re.compile(r"[a-z0-9][a-z0-9_-]*")


@dataclass(frozen=True, repr=False)
class OpenAICompatProvider:
    """One OpenAI-compatible endpoint (OpenAI, OpenRouter, Groq, a local Ollama or vLLM, ...).

    Set in the environment as OPENAI_COMPAT_<NAME>_..., for each name in OPENAI_COMPAT_PROVIDERS.
    """

    name: str  # lowercase, e.g. "openrouter"; model ids are "openrouter:<model>"
    env_prefix: str  # e.g. "OPENAI_COMPAT_OPENROUTER_", to name the variables in error messages
    label: str  # shown to the student, e.g. "OpenRouter"
    base_url: str  # e.g. https://openrouter.ai/api/v1
    api_key: str | None  # None for a local server that needs no key
    models: tuple[str, ...]  # the models a student can choose, in this order
    send_pdf: bool  # True (default): attach the PDF too. False: send only the page text (works everywhere).
    json_mode: str  # one of JSON_MODES
    reasoning_effort: str | None  # sent as reasoning_effort when set, e.g. "high"


def _openai_compat_provider(name: str) -> OpenAICompatProvider:
    """Read the OPENAI_COMPAT_<NAME>_* variables of one provider."""
    prefix = "OPENAI_COMPAT_" + name.upper().replace("-", "_") + "_"
    models = tuple(model.strip() for model in os.getenv(prefix + "MODELS", "").split(",") if model.strip())
    if not models:
        raise RuntimeError(f"{prefix}MODELS is missing: list the models of '{name}', comma-separated.")
    json_mode = os.getenv(prefix + "JSON_MODE", "").strip().lower() or "json_schema"
    if json_mode not in JSON_MODES:
        raise RuntimeError(f"{prefix}JSON_MODE must be empty or one of: {', '.join(JSON_MODES)}.")
    return OpenAICompatProvider(
        name=name,
        env_prefix=prefix,
        label=os.getenv(prefix + "LABEL", "").strip() or name,
        base_url=_required(prefix + "BASE_URL").strip().rstrip("/"),
        api_key=os.getenv(prefix + "API_KEY", "").strip() or None,
        models=models,
        send_pdf=_flag(prefix + "SEND_PDF", default=True),
        json_mode=json_mode,
        reasoning_effort=os.getenv(prefix + "REASONING_EFFORT", "").strip().lower() or None,
    )


def _openai_compat_providers() -> tuple[OpenAICompatProvider, ...]:
    """The providers named in OPENAI_COMPAT_PROVIDERS. Empty = only the Gemini models."""
    names = [name.strip().lower() for name in os.getenv("OPENAI_COMPAT_PROVIDERS", "").split(",") if name.strip()]
    for name in names:
        if not _PROVIDER_NAME.fullmatch(name):
            raise RuntimeError(
                f"OPENAI_COMPAT_PROVIDERS: '{name}' must use only letters, digits, - and _, e.g. openrouter."
            )
    if len(set(names)) != len(names):
        raise RuntimeError("OPENAI_COMPAT_PROVIDERS names a provider twice.")
    return tuple(_openai_compat_provider(name) for name in names)


def _project_path(path_text: str) -> Path:
    """Turn a path from .env into an absolute path; relative paths start at the project root."""
    path = Path(path_text)
    return path if path.is_absolute() else PROJECT_ROOT / path


@dataclass(frozen=True, repr=False)
class Settings:
    gemini_api_key: str
    gemini_model: str
    gemini_timeout_seconds: int
    gemini_thinking_level: str | None  # None = the model's default
    gemini_fallback_model: str | None  # tried once when GEMINI_MODEL is overloaded or out of quota
    gemini_fallback_thinking_level: str | None
    # More models a student can choose, from OpenAI-compatible endpoints. Empty = Gemini only.
    openai_compat_providers: tuple[OpenAICompatProvider, ...]
    openai_compat_timeout_seconds: int
    tidb_host: str
    tidb_port: int
    tidb_user: str
    tidb_password: str
    tidb_database: str
    tidb_ssl: bool  # False only for the local TiDB in compose.dev.yml, which has no TLS
    tidb_ca_path: Path
    # S3 bucket for the uploaded PDFs. On AWS, s3_endpoint_url is None.
    s3_endpoint_url: str | None  # e.g. http://localhost:9000 for RustFS from compose.dev.yml
    s3_region: str
    s3_bucket: str
    s3_access_key_id: str
    s3_secret_access_key: str
    # Upload limits, the same for every format (PDF, PPTX and PPT). See app/slides.py.
    max_upload_mb: int  # the uploaded file, and the PDF made from a PowerPoint file
    max_pages: int  # pages of a PDF, slides of a PowerPoint file
    # Gotenberg (LibreOffice behind an HTTP API) converts PPTX and PPT to PDF. None = PDF only.
    gotenberg_url: str | None  # e.g. http://localhost:3000
    gotenberg_basic_auth: str | None  # "username:password" for a Gotenberg with basic auth on
    conversion_timeout_seconds: int
    upload_dir: Path
    frontend_origins: tuple[str, ...]  # web addresses allowed to call this API from a browser
    # Sign-in with Supabase. None = sign-in is off: guests still work, tokens get 503.
    supabase_url: str | None  # e.g. https://abcd1234.supabase.co
    supabase_jwt_secret: str | None  # only for projects that still sign tokens with HS256
    # The sample decks: every PDF in this folder is stored, processed once and shown as a sample.
    sample_decks_dir: Path
    seed_sample_decks: bool  # False = do not store or process the sample decks at startup


settings = Settings(
    gemini_api_key=_required("GEMINI_API_KEY"),
    gemini_model=_required("GEMINI_MODEL"),
    gemini_timeout_seconds=int(os.getenv("GEMINI_TIMEOUT_SECONDS", "180")),
    # Optional. Lite models need "high" to write out every formula and calculation.
    gemini_thinking_level=_thinking_level(os.getenv("GEMINI_THINKING_LEVEL")),
    # Optional backup model. Empty = no fallback: an overloaded GEMINI_MODEL shows an error.
    gemini_fallback_model=os.getenv("GEMINI_FALLBACK_MODEL", "").strip() or None,
    gemini_fallback_thinking_level=_thinking_level(os.getenv("GEMINI_FALLBACK_THINKING_LEVEL")),
    openai_compat_providers=_openai_compat_providers(),
    openai_compat_timeout_seconds=_positive_int("OPENAI_COMPAT_TIMEOUT_SECONDS", 180),
    tidb_host=_required("TIDB_HOST"),
    tidb_port=int(_required("TIDB_PORT")),
    tidb_user=_required("TIDB_USER"),
    tidb_password=_required("TIDB_PASSWORD"),
    tidb_database=_required("TIDB_DATABASE"),
    # TiDB Cloud only accepts encrypted connections, so SSL is on unless TIDB_SSL=false.
    tidb_ssl=_flag("TIDB_SSL", default=True),
    # Optional. Empty = use certifi's certificate list, which includes the one TiDB Cloud uses
    # (ISRG Root X1), so the server needs no certificate file.
    tidb_ca_path=_project_path(os.environ["TIDB_CA_PATH"]) if os.getenv("TIDB_CA_PATH") else Path(certifi.where()),
    s3_endpoint_url=os.getenv("S3_ENDPOINT_URL", "").strip().rstrip("/") or None,
    s3_region=os.getenv("S3_REGION", "").strip() or "us-east-1",
    s3_bucket=_required("S3_BUCKET"),
    s3_access_key_id=_required("S3_ACCESS_KEY_ID"),
    s3_secret_access_key=_required("S3_SECRET_ACCESS_KEY"),
    max_upload_mb=_positive_int("MAX_UPLOAD_MB", 30),
    max_pages=_positive_int("MAX_PAGES", 150),
    gotenberg_url=os.getenv("GOTENBERG_URL", "").strip().rstrip("/") or None,
    gotenberg_basic_auth=_gotenberg_basic_auth(),
    # Keep Gotenberg's own --api-timeout shorter than this (see compose.dev.yml), so Gotenberg
    # stops a slow conversion first and the student sees why.
    conversion_timeout_seconds=_positive_int("CONVERSION_TIMEOUT_SECONDS", 120),
    upload_dir=PROJECT_ROOT / "uploads",
    # The Vite dev server runs on port 5173. Comma-separated list if you need others.
    frontend_origins=tuple(
        origin.strip()
        for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
        if origin.strip()
    ),
    supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/") or None,
    supabase_jwt_secret=os.getenv("SUPABASE_JWT_SECRET", "").strip() or None,
    # The web app serves the same files, so a visitor can download the slides of a sample.
    sample_decks_dir=_project_path(os.getenv("SAMPLE_DECKS_DIR", "").strip() or "frontend/public/sample-decks"),
    seed_sample_decks=_flag("SEED_SAMPLE_DECKS", default=True),
)

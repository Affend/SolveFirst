"""Offline tests for the OpenAI-compatible endpoints: OPENAI_COMPAT_PROVIDERS and its models.

Nothing here connects to a model: the SDK call is replaced by a fake that records its arguments.
These import the app settings, so a .env file (or the same environment variables) must exist.
"""

import dataclasses
import json
from types import SimpleNamespace

import httpx2
import openai
import pytest
from fastapi.testclient import TestClient

import app.ai as ai
import app.main as main
import app.openai_compat as openai_compat
from app.ai_errors import AIAuthError, AIBusyError, AIError, AIQuotaError, AITimeoutError
from app.config import OpenAICompatProvider, _openai_compat_providers
from app.main import app
from app.models import Document, Page
from app.schemas import ExtractionResult, ExtractionWithAiExamples

PAGE_TEXTS = ["Week 1", "Example 1: find the dynamic range"]


def provider(**changes) -> OpenAICompatProvider:
    values = dict(
        name="local",
        env_prefix="OPENAI_COMPAT_LOCAL_",
        label="Local server",
        base_url="http://localhost:11434/v1",
        api_key=None,
        models=("qwen3:8b", "llama3.3"),
        send_pdf=False,
        json_mode="json_schema",
        reasoning_effort=None,
    )
    return OpenAICompatProvider(**{**values, **changes})


def use_providers(monkeypatch, *providers, **changes):
    """Run the test with these providers (the real settings object is frozen)."""
    settings = dataclasses.replace(
        ai.settings,
        gemini_model="gemini-3.5-flash",
        gemini_fallback_model="gemini-3.5-flash-lite",
        openai_compat_providers=providers,
        **changes,
    )
    monkeypatch.setattr(ai, "settings", settings)
    monkeypatch.setattr(openai_compat, "settings", settings)


class FakeStream:
    """What create(stream=True) returns: a context manager that yields the chunks."""

    def __init__(self, chunks):
        self.chunks = chunks

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        return None

    def __iter__(self):
        return iter(self.chunks)


def chunk(content: str | None, finish_reason: str | None = None):
    delta = SimpleNamespace(content=content)
    return SimpleNamespace(choices=[SimpleNamespace(delta=delta, finish_reason=finish_reason)])


def completion(content: str | None, finish_reason: str = "stop") -> FakeStream:
    """A streamed answer: the text in two pieces, then the finish reason, then a usage-only chunk."""
    middle = len(content or "") // 2
    pieces = [content[:middle], content[middle:]] if content else [content]
    chunks = [chunk(piece) for piece in pieces] + [chunk(None, finish_reason), SimpleNamespace(choices=[])]
    return FakeStream(chunks)


def fake_client(monkeypatch, answer) -> list[dict]:
    """Replace the SDK client of every provider. answer is a completion or an exception to raise."""
    calls = []

    def create(**kwargs):
        calls.append(kwargs)
        if isinstance(answer, Exception):
            raise answer
        return answer

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(openai_compat, "client_for", lambda provider: client)
    return calls


# OPENAI_COMPAT_PROVIDERS


def clear_env(monkeypatch):
    import os

    for key in list(os.environ):
        if key.startswith("OPENAI_COMPAT_"):
            monkeypatch.delenv(key)


def test_no_providers_means_gemini_only(monkeypatch):
    clear_env(monkeypatch)
    assert _openai_compat_providers() == ()


def test_providers_are_read_from_their_variables(monkeypatch):
    clear_env(monkeypatch)
    monkeypatch.setenv("OPENAI_COMPAT_PROVIDERS", "OpenRouter, local-ollama")
    monkeypatch.setenv("OPENAI_COMPAT_OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1/")
    monkeypatch.setenv("OPENAI_COMPAT_OPENROUTER_API_KEY", "sk-test")
    monkeypatch.setenv("OPENAI_COMPAT_OPENROUTER_MODELS", "openai/gpt-5-mini, google/gemma-3-27b-it")
    monkeypatch.setenv("OPENAI_COMPAT_OPENROUTER_LABEL", "OpenRouter")
    monkeypatch.setenv("OPENAI_COMPAT_LOCAL_OLLAMA_SEND_PDF", "false")
    monkeypatch.setenv("OPENAI_COMPAT_OPENROUTER_REASONING_EFFORT", "High")
    monkeypatch.setenv("OPENAI_COMPAT_LOCAL_OLLAMA_BASE_URL", "http://localhost:11434/v1")
    monkeypatch.setenv("OPENAI_COMPAT_LOCAL_OLLAMA_MODELS", "qwen3:8b")
    monkeypatch.setenv("OPENAI_COMPAT_LOCAL_OLLAMA_JSON_MODE", "json_object")

    openrouter, ollama = _openai_compat_providers()

    assert openrouter.name == "openrouter"
    assert openrouter.base_url == "https://openrouter.ai/api/v1"  # no / at the end
    assert openrouter.api_key == "sk-test"
    assert openrouter.models == ("openai/gpt-5-mini", "google/gemma-3-27b-it")
    assert openrouter.label == "OpenRouter"
    assert openrouter.send_pdf is True  # the default: the PDF and its page text
    assert openrouter.json_mode == "json_schema"  # the default
    assert openrouter.reasoning_effort == "high"
    assert ollama.name == "local-ollama"
    assert ollama.env_prefix == "OPENAI_COMPAT_LOCAL_OLLAMA_"
    assert ollama.label == "local-ollama"  # no label: the name
    assert ollama.api_key is None
    assert ollama.send_pdf is False
    assert ollama.json_mode == "json_object"
    assert ollama.reasoning_effort is None


@pytest.mark.parametrize(
    "env, message",
    [
        ({"OPENAI_COMPAT_PROVIDERS": "open router"}, "only letters, digits"),
        ({"OPENAI_COMPAT_PROVIDERS": "a,A", "OPENAI_COMPAT_A_BASE_URL": "x", "OPENAI_COMPAT_A_MODELS": "m"}, "twice"),
        ({"OPENAI_COMPAT_PROVIDERS": "a", "OPENAI_COMPAT_A_MODELS": "m"}, "OPENAI_COMPAT_A_BASE_URL"),
        ({"OPENAI_COMPAT_PROVIDERS": "a", "OPENAI_COMPAT_A_BASE_URL": "x"}, "OPENAI_COMPAT_A_MODELS"),
        (
            {
                "OPENAI_COMPAT_PROVIDERS": "a",
                "OPENAI_COMPAT_A_BASE_URL": "x",
                "OPENAI_COMPAT_A_MODELS": "m",
                "OPENAI_COMPAT_A_JSON_MODE": "xml",
            },
            "OPENAI_COMPAT_A_JSON_MODE",
        ),
    ],
)
def test_wrong_provider_settings_stop_the_server_with_a_clear_message(monkeypatch, env, message):
    clear_env(monkeypatch)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    with pytest.raises(RuntimeError, match=message):
        _openai_compat_providers()


# The models a student can choose


def test_models_list_gemini_first_then_every_provider_model(monkeypatch):
    use_providers(monkeypatch, provider(), provider(name="router", label="OpenRouter", models=("x/y",), send_pdf=True))
    models = ai.available_models()
    assert [model.id for model in models] == ["default", "lite", "local:qwen3:8b", "local:llama3.3", "router:x/y"]
    assert models[0].name == "Gemini 3.5 Flash" and models[0].is_default
    assert models[1].name == "Gemini 3.5 Flash-Lite"
    assert models[2].detail == "Local server. Reads the text of the slides only."
    assert models[4].detail == "OpenRouter. Reads the PDF and its text."
    assert not any(model.is_default for model in models[1:])


def test_lite_is_not_offered_without_a_fallback_model(monkeypatch):
    use_providers(monkeypatch)
    monkeypatch.setattr(ai, "settings", dataclasses.replace(ai.settings, gemini_fallback_model=None))
    assert [model.id for model in ai.available_models()] == ["default"]


def test_models_endpoint(monkeypatch):
    use_providers(monkeypatch, provider())
    response = TestClient(app).get("/models")
    assert response.status_code == 200
    assert response.json()[2] == {
        "id": "local:qwen3:8b",
        "name": "qwen3:8b",
        "detail": "Local server. Reads the text of the slides only.",
        "note": "qwen3:8b runs alone. If it fails, try again or choose Gemini 3.5 Flash.",
        "is_default": False,
    }


def test_an_unknown_model_is_refused(monkeypatch):
    use_providers(monkeypatch, provider())
    with pytest.raises(ai.UnknownModelError):
        ai.extract_problems(b"%PDF-test", PAGE_TEXTS, model="local:not-listed")
    with pytest.raises(ai.UnknownModelError):
        ai.extract_problems(b"%PDF-test", PAGE_TEXTS, model="other:qwen3:8b")


def add_deck(db) -> str:
    document = Document(
        filename="week-1.pdf", stored_path="uploads/week-1.pdf", file_sha256="c" * 64, page_count=len(PAGE_TEXTS)
    )
    document.pages = [Page(page_number=n, text=text) for n, text in enumerate(PAGE_TEXTS, start=1)]
    db.add(document)
    db.commit()
    return document.public_id


def test_the_process_endpoint_refuses_an_unknown_model(db, monkeypatch):
    use_providers(monkeypatch, provider())
    monkeypatch.setattr(main, "extract_problems", lambda *args, **kwargs: pytest.fail("a model was called"))
    document_id = add_deck(db)
    response = TestClient(app).post(f"/documents/{document_id}/process?model=local:not-listed")
    assert response.status_code == 400
    assert response.json()["detail"] == "This model isn't available on this server. Choose another model."


def test_the_process_endpoint_sends_the_chosen_model(db, monkeypatch, tmp_path):
    use_providers(monkeypatch, provider())
    pdf = tmp_path / "deck.pdf"
    pdf.write_bytes(b"%PDF-test")
    monkeypatch.setattr(main, "stored_pdf_path", lambda document: pdf)
    fake_client(monkeypatch, completion('{"problems": []}'))
    document_id = add_deck(db)
    response = TestClient(app).post(f"/documents/{document_id}/process?model=local:qwen3:8b")
    assert response.status_code == 200
    assert response.json()["model_name"] == "qwen3:8b"


def test_a_provider_model_goes_to_its_endpoint(monkeypatch):
    use_providers(monkeypatch, provider())
    calls = fake_client(monkeypatch, completion('{"problems": []}'))
    result, model_used = ai.extract_problems(b"%PDF-test", PAGE_TEXTS, model="local:qwen3:8b")
    assert result.problems == []
    assert model_used == "qwen3:8b"  # saved as the document's model_name
    assert calls[0]["model"] == "qwen3:8b"
    assert calls[0]["stream"] is True


def test_the_streamed_pieces_are_joined(monkeypatch):
    use_providers(monkeypatch, provider())
    fake_client(monkeypatch, completion('{"problems": [], "ai_examples": []}'))
    result = openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS, ai_examples=True)
    assert result.problems == [] and result.ai_examples == []


def test_a_stream_longer_than_the_timeout_is_an_error(monkeypatch):
    use_providers(monkeypatch, provider(), openai_compat_timeout_seconds=1)
    fake_client(monkeypatch, completion('{"problems": []}'))
    times = [0.0, 0.5, 2.0]  # the start, the first chunk, the second chunk
    monkeypatch.setattr(openai_compat, "time", SimpleNamespace(monotonic=lambda: times.pop(0)))
    with pytest.raises(AITimeoutError, match="took too long"):
        openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS)


def test_an_error_in_the_middle_of_a_stream_is_translated(monkeypatch):
    use_providers(monkeypatch, provider())

    def broken_chunks():
        yield chunk('{"problems": ')
        raise openai.APIConnectionError(request=REQUEST)

    fake_client(monkeypatch, FakeStream(broken_chunks()))
    with pytest.raises(AIBusyError, match="can't be reached"):
        openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS)


# The request


def test_text_only_request_with_a_json_schema():
    request = openai_compat.build_request(provider(), "qwen3:8b", b"%PDF-test", PAGE_TEXTS, ai_examples=False)
    [message] = request["messages"]
    [part] = message["content"]
    assert part["type"] == "text"
    assert "The PDF itself is not attached" in part["text"]
    assert "=== PAGE 2 ===\nExample 1" in part["text"]
    assert "AI practice examples" not in part["text"]
    assert request["response_format"]["type"] == "json_schema"
    assert request["response_format"]["json_schema"]["name"] == "ExtractionResult"
    assert request["response_format"]["json_schema"]["strict"] is False
    assert "reasoning_effort" not in request


def test_the_pdf_is_attached_when_send_pdf_is_on():
    request = openai_compat.build_request(
        provider(send_pdf=True), "gpt-5-mini", b"%PDF-test", PAGE_TEXTS, ai_examples=False
    )
    file_part, text_part = request["messages"][0]["content"]
    assert file_part["type"] == "file"
    assert file_part["file"]["file_data"] == "data:application/pdf;base64,JVBERi10ZXN0"
    assert "The attached PDF is a lecture slide deck" in text_part["text"]


def test_json_object_mode_puts_the_schema_in_the_prompt():
    request = openai_compat.build_request(
        provider(json_mode="json_object"), "m", b"%PDF-test", PAGE_TEXTS, ai_examples=True
    )
    text = request["messages"][0]["content"][0]["text"]
    assert request["response_format"] == {"type": "json_object"}
    assert json.dumps(ExtractionWithAiExamples.model_json_schema()) in text
    assert "AI practice examples" in text


def test_reasoning_effort_is_sent_when_set():
    request = openai_compat.build_request(provider(reasoning_effort="high"), "m", b"", PAGE_TEXTS, False)
    assert request["reasoning_effort"] == "high"


# The answer


def test_ai_examples_are_read(monkeypatch):
    use_providers(monkeypatch, provider())
    fake_client(monkeypatch, completion('{"problems": [], "ai_examples": []}'))
    result = openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS, ai_examples=True)
    assert isinstance(result, ExtractionWithAiExamples)


def test_a_json_code_fence_is_removed(monkeypatch):
    use_providers(monkeypatch, provider())
    fake_client(monkeypatch, completion('```json\n{"problems": []}\n```'))
    result = openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS)
    assert type(result) is ExtractionResult and result.problems == []


def test_an_answer_cut_off_at_the_output_limit_is_an_error(monkeypatch):
    use_providers(monkeypatch, provider())
    fake_client(monkeypatch, completion('{"problems": [', finish_reason="length"))
    with pytest.raises(AIError, match="cut off"):
        openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS)


@pytest.mark.parametrize("content", ["not json", "", None])
def test_an_unreadable_answer_is_an_error(monkeypatch, content):
    use_providers(monkeypatch, provider())
    fake_client(monkeypatch, completion(content))
    with pytest.raises(AIError, match="can't read"):
        openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS)


# Errors

REQUEST = httpx2.Request("POST", "http://localhost:11434/v1/chat/completions")


def status_error(status: int) -> openai.APIStatusError:
    return openai.APIStatusError("error", response=httpx2.Response(status, request=REQUEST), body=None)


@pytest.mark.parametrize(
    "exc, error_type, message",
    [
        (openai.APITimeoutError(request=REQUEST), AITimeoutError, "took too long"),
        (openai.APIConnectionError(request=REQUEST), AIBusyError, "can't be reached"),
        (status_error(429), AIQuotaError, "rate limit"),
        (status_error(401), AIAuthError, "OPENAI_COMPAT_LOCAL_API_KEY"),
        (status_error(404), AIError, "OPENAI_COMPAT_LOCAL_MODELS"),
        (status_error(400), AIError, "OPENAI_COMPAT_LOCAL_JSON_MODE"),
        (status_error(503), AIBusyError, "overloaded"),
    ],
)
def test_sdk_errors_become_clear_messages(monkeypatch, exc, error_type, message):
    use_providers(monkeypatch, provider())
    fake_client(monkeypatch, exc)
    with pytest.raises(error_type, match=message) as raised:
        openai_compat.extract_problems(provider(), "m", b"", PAGE_TEXTS)
    assert type(raised.value) is error_type
    assert raised.value.message.startswith("Local server")


def test_a_local_server_without_a_key_gets_a_placeholder_key(monkeypatch):
    openai_compat._clients.clear()
    client = openai_compat.client_for(provider(name="keyless-test"))
    assert client.api_key == openai_compat.NO_KEY
    assert client.max_retries == 1
    openai_compat._clients.clear()

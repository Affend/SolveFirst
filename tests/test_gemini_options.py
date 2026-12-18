"""Offline tests for the Gemini options: GEMINI_THINKING_LEVEL and GEMINI_FALLBACK_MODEL.

Nothing here connects to Gemini: the SDK call is replaced by a fake that records its arguments.
These import the app settings, so a .env file (or the same environment variables) must exist.
"""

import dataclasses
from types import SimpleNamespace

import pytest

import app.gemini as gemini
from app.ai_errors import AIAuthError, AIBusyError, AIQuotaError, AITimeoutError
from app.config import _thinking_level

EMPTY_ANSWER = SimpleNamespace(output_text='{"problems": []}')


class FakeApiError(Exception):
    """Looks like an SDK error with an HTTP status code."""

    def __init__(self, status_code):
        super().__init__(f"status {status_code}")
        self.status_code = status_code


def use_settings(monkeypatch, **changes):
    """Run the test with some settings changed (the real settings object is frozen)."""
    monkeypatch.setattr(gemini, "settings", dataclasses.replace(gemini.settings, **changes))


def fake_gemini(monkeypatch, answers):
    """Replace the Gemini call. answers maps a model name to an exception to raise or a reply.
    Returns the list of calls, each the keyword arguments of one call."""
    calls = []

    def fake_create(**kwargs):
        calls.append(kwargs)
        answer = answers[kwargs["model"]]
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(gemini.client.interactions, "create", fake_create)
    return calls


# GEMINI_THINKING_LEVEL


def test_thinking_level_empty_means_model_default():
    assert _thinking_level(None) is None
    assert _thinking_level("") is None
    assert _thinking_level("   ") is None


def test_thinking_level_accepts_known_values_in_any_case():
    assert _thinking_level("high") == "high"
    assert _thinking_level(" HIGH ") == "high"
    assert _thinking_level("minimal") == "minimal"


def test_thinking_level_rejects_unknown_values():
    with pytest.raises(RuntimeError, match="GEMINI_THINKING_LEVEL"):
        _thinking_level("very-high")


def test_thinking_level_is_sent_when_set(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_thinking_level="high")
    calls = fake_gemini(monkeypatch, {"main": EMPTY_ANSWER})
    result, model = gemini.extract_problems(b"%PDF-test", ["page one"])
    assert result.problems == [] and model == "main"
    assert calls[0]["generation_config"] == {"thinking_level": "high"}


def test_nothing_extra_is_sent_when_thinking_level_is_empty(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_thinking_level=None)
    calls = fake_gemini(monkeypatch, {"main": EMPTY_ANSWER})
    gemini.extract_problems(b"%PDF-test", ["page one"])
    assert "generation_config" not in calls[0]


# GEMINI_FALLBACK_MODEL


@pytest.mark.parametrize("status", [503, 500, 429])
def test_fallback_is_used_when_main_model_is_busy_or_out_of_quota(monkeypatch, status):
    use_settings(
        monkeypatch,
        gemini_model="main",
        gemini_thinking_level=None,
        gemini_fallback_model="backup",
        gemini_fallback_thinking_level="high",
    )
    calls = fake_gemini(monkeypatch, {"main": FakeApiError(status), "backup": EMPTY_ANSWER})
    result, model = gemini.extract_problems(b"%PDF-test", ["page one"])
    assert result.problems == []
    assert model == "backup"  # saved as the document's model_name
    assert [call["model"] for call in calls] == ["main", "backup"]
    assert calls[1]["generation_config"] == {"thinking_level": "high"}  # the backup's own level


def test_no_fallback_after_a_timeout(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_fallback_model="backup")
    calls = fake_gemini(monkeypatch, {"main": TimeoutError(), "backup": EMPTY_ANSWER})
    with pytest.raises(AITimeoutError):
        gemini.extract_problems(b"%PDF-test", ["page one"])
    assert [call["model"] for call in calls] == ["main"]


def test_no_fallback_when_the_api_key_is_rejected(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_fallback_model="backup")
    calls = fake_gemini(monkeypatch, {"main": FakeApiError(401), "backup": EMPTY_ANSWER})
    with pytest.raises(AIAuthError):
        gemini.extract_problems(b"%PDF-test", ["page one"])
    assert [call["model"] for call in calls] == ["main"]


def test_busy_error_is_shown_when_no_fallback_is_set(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_fallback_model=None)
    calls = fake_gemini(monkeypatch, {"main": FakeApiError(503)})
    with pytest.raises(AIBusyError):
        gemini.extract_problems(b"%PDF-test", ["page one"])
    assert len(calls) == 1


def test_fallback_error_is_shown_when_both_models_fail(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_fallback_model="backup")
    fake_gemini(monkeypatch, {"main": FakeApiError(503), "backup": FakeApiError(429)})
    with pytest.raises(AIQuotaError):
        gemini.extract_problems(b"%PDF-test", ["page one"])


# use_lite: the student chose Flash-Lite in the upload dialog


def test_lite_goes_straight_to_the_fallback_model(monkeypatch):
    use_settings(
        monkeypatch,
        gemini_model="main",
        gemini_thinking_level=None,
        gemini_fallback_model="backup",
        gemini_fallback_thinking_level="high",
    )
    calls = fake_gemini(monkeypatch, {"main": EMPTY_ANSWER, "backup": EMPTY_ANSWER})
    _, model = gemini.extract_problems(b"%PDF-test", ["page one"], use_lite=True)
    assert model == "backup"
    assert [call["model"] for call in calls] == ["backup"]
    assert calls[0]["generation_config"] == {"thinking_level": "high"}


def test_lite_does_not_retry_with_the_main_model(monkeypatch):
    use_settings(monkeypatch, gemini_model="main", gemini_fallback_model="backup")
    calls = fake_gemini(monkeypatch, {"main": EMPTY_ANSWER, "backup": FakeApiError(503)})
    with pytest.raises(AIBusyError):
        gemini.extract_problems(b"%PDF-test", ["page one"], use_lite=True)
    assert [call["model"] for call in calls] == ["backup"]

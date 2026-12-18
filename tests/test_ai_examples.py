"""Offline tests for "AI practice examples": new examples Gemini writes from the slides, on request.

Gemini is never called: app.main.extract_problems and the SDK call are replaced by fakes.
"""

import dataclasses
import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import app.gemini as gemini
import app.main as main
from app.main import app, build_problem_rows
from app.models import Document, Page, Problem
from app.schemas import ExtractionResult, ExtractionWithAiExamples

STEP = {
    "text": "Subtract the smallest value from the largest.",
    "formula": "DR = x_{max} - x_{min}",
    "work": ["DR = 3 - (-3) = 6"],
    "result": "$DR = 6$ V",
    "reason": "The dynamic range is the size of the input interval.",
    "page_number": 2,
    "source_quote": "dynamic range",
    "ai_derived": False,  # Gemini forgot to label it; an AI practice example is never in the slides
}


def problem(title: str, page: int) -> dict:
    return {
        "title": title,
        "page_number": page,
        "given": "$x$ goes from $-3$ to $3$ V.",
        "asked": "The dynamic range.",
        "concept": "Dynamic range.",
        "steps": [STEP],
        "final_answer": "The dynamic range is $6$ V.",
    }


PAGE_TEXTS = ["Week 1", "The dynamic range is the difference.", "Example 1: find the dynamic range"]


# The Gemini request


def fake_gemini(monkeypatch, answer: dict) -> list[dict]:
    use = dataclasses.replace(gemini.settings, gemini_model="main", gemini_thinking_level=None)
    monkeypatch.setattr(gemini, "settings", use)
    calls = []

    def fake_create(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(output_text=json.dumps(answer))

    monkeypatch.setattr(gemini.client.interactions, "create", fake_create)
    return calls


def test_without_ai_examples_the_request_is_unchanged(monkeypatch):
    calls = fake_gemini(monkeypatch, {"problems": []})
    result, _ = gemini.extract_problems(b"%PDF-test", PAGE_TEXTS)
    assert type(result) is ExtractionResult
    assert "ai_examples" not in calls[0]["response_format"]["schema"]["properties"]
    assert "AI practice examples" not in calls[0]["input"][1]["text"]


def test_ai_examples_are_asked_for_and_read(monkeypatch):
    calls = fake_gemini(monkeypatch, {"problems": [], "ai_examples": [problem("Practice", 2)]})
    result, _ = gemini.extract_problems(b"%PDF-test", PAGE_TEXTS, ai_examples=True)
    assert isinstance(result, ExtractionWithAiExamples)
    assert [example.title for example in result.ai_examples] == ["Practice"]
    assert "ai_examples" in calls[0]["response_format"]["schema"]["properties"]
    assert "AI practice examples" in calls[0]["input"][1]["text"]


# The rows saved from Gemini's answer


def test_ai_examples_come_after_the_slide_examples_and_are_labeled():
    extraction = ExtractionWithAiExamples.model_validate(
        {"problems": [problem("From the slides", 3)], "ai_examples": [problem("Practice", 2)]}
    )
    rows = build_problem_rows(extraction, PAGE_TEXTS)
    assert [(row.position, row.title, row.ai_generated) for row in rows] == [
        (1, "From the slides", False),
        (2, "Practice", True),
    ]
    assert rows[0].steps[0].ai_derived is False  # as Gemini said
    assert rows[1].steps[0].ai_derived is True  # every step of a practice example
    assert rows[1].steps[0].quote_verified is True  # still cites the slide that explains the method


# POST /documents/{id}/process


@pytest.fixture
def gemini_answers(monkeypatch, tmp_path):
    """Replace Gemini in the endpoint. Returns the ai_examples value of each call."""
    pdf = tmp_path / "deck.pdf"
    pdf.write_bytes(b"%PDF-test")
    monkeypatch.setattr(main, "stored_pdf_path", lambda document: pdf)
    calls = []

    def fake_extract(pdf_bytes, page_texts, model="default", ai_examples=False):
        calls.append(ai_examples)
        answer = {"problems": [problem("From the slides", 3)]}
        if ai_examples:
            return ExtractionWithAiExamples.model_validate({**answer, "ai_examples": [problem("Practice", 2)]}), "main"
        return ExtractionResult.model_validate(answer), "main"

    monkeypatch.setattr(main, "extract_problems", fake_extract)
    return calls


def add_deck(db, status: str = "uploaded", ai_examples: bool = False, is_sample: bool = False) -> str:
    document = Document(
        filename="week-1.pdf",
        stored_path="uploads/week-1.pdf",
        file_sha256="a" * 64,
        page_count=len(PAGE_TEXTS),
        status=status,
        ai_examples=ai_examples,
        is_sample=is_sample,
    )
    document.pages = [Page(page_number=n, text=text) for n, text in enumerate(PAGE_TEXTS, start=1)]
    if status == "processed":
        document.problems = [Problem(position=1, title="Old", given="", asked="", concept="")]
    db.add(document)
    db.commit()
    return document.public_id


def process(document_id: str, ai_examples: bool):
    query = "?ai_examples=true" if ai_examples else ""
    return TestClient(app).post(f"/documents/{document_id}/process{query}")


def test_processing_with_ai_examples_saves_and_returns_them(db, gemini_answers):
    body = process(add_deck(db), ai_examples=True).json()
    assert gemini_answers == [True]
    assert body["ai_examples"] is True and body["cached"] is False
    assert [p["ai_generated"] for p in body["problems"]] == [False, True]
    assert body["message"] == "Found 1 example problem(s). Added 1 AI practice example(s)."


def test_a_result_without_ai_examples_is_processed_again_when_they_are_asked_for(db, gemini_answers):
    body = process(add_deck(db, status="processed"), ai_examples=True).json()
    assert gemini_answers == [True]
    assert [p["title"] for p in body["problems"]] == ["From the slides", "Practice"]


def test_a_result_with_ai_examples_also_answers_a_request_without_them(db, gemini_answers):
    body = process(add_deck(db, status="processed", ai_examples=True), ai_examples=False).json()
    assert gemini_answers == []
    assert body["cached"] is True and body["ai_examples"] is True


def test_a_sample_is_never_processed_again_for_ai_examples(db, gemini_answers):
    body = process(add_deck(db, status="processed", is_sample=True), ai_examples=True).json()
    assert gemini_answers == []
    assert body["cached"] is True and body["ai_examples"] is False

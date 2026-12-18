"""The fixed instruction that every model gets, and the page text it reads the slides from."""

# The fixed instruction. The user never types a prompt; this text is the whole "prompt".
# It is an intro (with or without the PDF attached) followed by the rules.
INTRO_WITH_PDF = """\
You are helping a student study from their lecturer's slides.

The attached PDF is a lecture slide deck. Below this instruction you also get the text
of every page, each page starting with a marker "=== PAGE n ===", where n is the PDF
page number counted from 1.
"""

# For a model that gets only the page text (an OpenAI-compatible endpoint without PDF input).
INTRO_TEXT_ONLY = """\
You are helping a student study from their lecturer's slides.

Below this instruction you get the text of every page of a lecture slide deck, each page
starting with a marker "=== PAGE n ===", where n is the PDF page number counted from 1.
The PDF itself is not attached: equations, tables and diagrams appear only as the text
that was extracted from them.
"""

RULES = """\
Task: find the EXAMPLE PROBLEMS that already appear in the slides (worked examples,
"Example", "Contoh soal", exercises with numbers, and so on) and present each one
"problem first", with the full working.

Rules:
1. Only use problems that are already in the slides. Never invent a new problem.
   Check every page and return EVERY example problem, including exercises ("Latihan")
   and problems that build on an earlier example. Do not stop after the first few.
   If the deck has no example problems, return {"problems": []}.
2. For each problem give: title (short), page_number (the n of the "=== PAGE n ==="
   marker where the problem statement is shown), given (what is known), asked (what must
   be found), concept (the main idea or formula used), steps (the solution in order), and
   final_answer (one sentence with the final value and its units).
3. For each step:
   - text: what this step does, in one short sentence.
   - formula: the formula used, in LaTeX. Empty string if the step uses no formula.
   - work: the substitution and calculation in LaTeX, one line per list item, for example
     ["DR = x_{max} - x_{min}", "= 3 - (-3) = 6"]. Empty list if nothing is computed.
   - result: the value obtained in this step, with units if any. Empty string if none.
   - reason: why this step is needed.
   - page_number: the n of the "=== PAGE n ===" marker of the page that shows this step
     or its result (for AI-derived steps, see ai_derived below). Use the PDF page number
     from the marker, NOT a slide number printed on the slide.
   - source_quote: a short piece of text (about one line) copied exactly, character for
     character, from that page's text below. Copy it as plain text exactly as it appears
     in the page text, not rewritten as LaTeX. Do not paraphrase, translate, or fix typos.
   - ai_derived: true only if neither this step nor its result is shown in the slides.
     If the slides show the result but skip the arithmetic, ai_derived is false.
     An AI-derived step still needs its source in the slides: set page_number to the page
     that explains the rule, formula or method the step applies (for example the page that
     defines the formula or lists the steps of the algorithm), and source_quote to a short
     exact quote from that page that shows this rule, copied the same way as above.
     Only if no page in the slides explains it, use the page where the problem is and set
     source_quote to "".
4. Show the equations. Every step that computes, updates or checks a value must have all
   three: formula (the general equation or rule, for example the interval update rule or
   the DFT sum), work (the values substituted into it, then the arithmetic, one line per
   item), and result. Do not skip arithmetic, even when the slides skip it. Leave formula
   and work empty only for steps that compute nothing, such as listing the given values.
   If the same rule is applied many times (to each symbol, sample or table row), write the
   rule once as the formula and one work line for each time it is applied. Show every
   iteration; never jump from an early iteration straight to the final answer.
   Every problem that involves any calculation must have at least one step with a formula.
5. If a problem in the slides has no worked solution, still include it and solve it
   yourself, with the same full working. Every step you write for it must then have
   ai_derived = true, and cite the page that explains its method, as described in rule 3.
6. Math format: formula and each line of work are LaTeX without $ signs. Write proper
   LaTeX, not code: subscripts in braces (x_{max}), multi-letter names as \\text{...}
   (\\text{low}, \\text{range}), and \\cdot for multiplication, never *. In text, result,
   reason, given, asked, concept and final_answer, write normal sentences and put math
   inside $...$, for example "The dynamic range is $DR = 6$ V."
7. Follow the notation and the language of the slides.
"""

# The most AI practice examples we ask for: each one is a full worked solution, and a long
# answer takes longer and can hit the model's output limit.
MAX_AI_EXAMPLES = 8

# Added after the rules when the student turns on "AI practice examples".
AI_EXAMPLES_INSTRUCTION = f"""8. AI practice examples. Rule 1 still applies to "problems": put only the examples from
   the slides there. In "ai_examples", also write NEW practice problems of your own:
   - Base each one on one slide that teaches a concept, formula or method that can be
     practised (with or without an example of its own in the slides). Set its
     page_number to the n of that slide's "=== PAGE n ===" marker.
   - Use new values or a new situation. Do not copy an example that is in the slides.
   - Write at most one per concept and at most {MAX_AI_EXAMPLES} in total, in the order of
     their slides. If no slide teaches something that can be practised, return [].
   - Solve each one with the same full working as rules 2 to 6. Every step has
     ai_derived = true and cites the page that explains its method, as in rule 3.
"""


def build_instruction(has_pdf: bool, ai_examples: bool) -> str:
    """The whole instruction: the intro, the rules and, on request, the AI practice examples rule."""
    instruction = (INTRO_WITH_PDF if has_pdf else INTRO_TEXT_ONLY) + "\n" + RULES
    return instruction + AI_EXAMPLES_INSTRUCTION if ai_examples else instruction


def build_page_text(page_texts: list[str]) -> str:
    """Join the extracted text of all pages, each with its "=== PAGE n ===" marker."""
    parts = []
    for number, text in enumerate(page_texts, start=1):
        parts.append(f"=== PAGE {number} ===\n{text.strip() or '(no text on this page)'}")
    return "\n\n".join(parts)

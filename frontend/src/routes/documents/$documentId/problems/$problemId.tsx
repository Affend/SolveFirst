import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useLenis } from "lenis/react";
import { ErrorBox } from "../../../../components/ErrorBox";
import { Layout } from "../../../../components/Layout";
import { MathBlock, RichText } from "../../../../components/Math";
import { SampleBadge } from "../../../../components/SampleBadge";
import { PhoneQuestionSlide, PhoneStepSlide, SlidePanel, type ShownStep } from "../../../../components/SlidePanel";
import { aiStepSource, formulasUsed, problemPage } from "../../../../format";
import { useProblems } from "../../../../useProblems";

// Shown on hover over "Page reference not auto-verified".
const UNVERIFIED_HELP =
  "SolveFirst couldn't find this step's quote in the page's text, for example because the " +
  "formula on the slide is an image. Check the slide to confirm.";

export const Route = createFileRoute("/documents/$documentId/problems/$problemId")({
  component: SolutionPage,
});

function SolutionPage() {
  const params = Route.useParams();
  const { documentId } = params;
  const problemId = Number(params.problemId);
  const { state, retry } = useProblems(documentId);
  // The step whose slide is shown: under the question's slide on a laptop, under the step
  // itself on a phone (null = no step clicked yet).
  const [activeStep, setActiveStep] = useState<number | null>(null);
  // Hide folds the step's slide away; clicking a step's page button opens it again.
  const [stepSlideHidden, setStepSlideHidden] = useState(false);

  // Start at the top when opening a problem (coming from a scrolled list). Through Lenis, so a
  // smooth scroll still under way cannot pull the page back down.
  const lenis = useLenis();
  useEffect(() => {
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
  }, [problemId, lenis]);

  const backLink = (
    <Link to="/documents/$documentId" params={{ documentId }} className="back-link">
      ← All problems
    </Link>
  );

  if (state.status === "loading") {
    return (
      <Layout wide>
        <div className="status" role="status">
          <span className="spinner" aria-hidden="true" />
          <p>Loading solution…</p>
        </div>
      </Layout>
    );
  }

  if (state.status === "error") {
    return (
      <Layout wide>
        {backLink}
        <ErrorBox message={state.error.message} onRetry={retry} />
      </Layout>
    );
  }

  const problem = state.data.problems.find((p) => p.id === problemId);
  if (!problem) {
    return (
      <Layout wide>
        {backLink}
        <div className="notice">
          <p>We couldn't find this problem in the deck.</p>
        </div>
      </Layout>
    );
  }

  const shownStep = problem.steps.find((step) => step.step_number === activeStep);
  const questionPage = problemPage(problem);
  const hasAiSteps = problem.steps.some((step) => step.ai_derived);
  const formulas = formulasUsed(problem);

  // A step's page button opens its slide, or hides it again if that slide is already open.
  function toggleSlideFor(stepNumber: number) {
    if (stepNumber === activeStep && !stepSlideHidden) {
      setStepSlideHidden(true);
    } else {
      setActiveStep(stepNumber);
      setStepSlideHidden(false);
    }
  }

  const shownSlide: ShownStep | null = shownStep
    ? { number: shownStep.step_number, page: shownStep.page_number, isMethod: aiStepSource(shownStep) !== null }
    : null;

  return (
    <Layout wide>
      {backLink}
      <div className="solution-layout">
        <article className="solution">
          <p className="eyebrow">
            Problem {problem.position}
            {problemPage(problem) !== null && ` · from page ${problemPage(problem)}`}
          </p>
          <h1>{problem.title}</h1>
          {state.data.is_sample && (
            <p className="sample-line">
              <SampleBadge />
            </p>
          )}
          {/* Phone only: the question's slide, folded away until the student taps Show. */}
          {questionPage !== null && (
            <PhoneQuestionSlide key={problem.id} documentId={documentId} pageNumber={questionPage} />
          )}

          <section className="field">
            <h2>Given</h2>
            <p>
              <RichText text={problem.given} />
            </p>
          </section>
          <section className="field">
            <h2>Asked</h2>
            <p>
              <RichText text={problem.asked} />
            </p>
          </section>
          <section className="field">
            <h2>Concept</h2>
            <p>
              <RichText text={problem.concept} />
            </p>
          </section>
          {/* The equations the steps below use, as a quick overview before the working. */}
          {formulas.length > 0 && (
            <section className="field">
              <h2>Formulas used</h2>
              <div className="formula-list">
                {formulas.map((formula) => (
                  <MathBlock key={formula} latex={formula} />
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="steps-title">Steps</h2>
            {hasAiSteps && (
              <p className="ai-note" role="note">
                <span className="badge-ai">AI-derived</span> steps are not shown in the slides.
                SolveFirst added them to complete the solution, so check them against your notes or
                with your lecturer. Where the slides explain the method, the step links to that page.
              </p>
            )}
            <ol className="steps">
              {problem.steps.map((step) => {
                const isActive = step.step_number === activeStep;
                const source = aiStepSource(step); // the slide text an AI-derived step is based on
                return (
                  <li
                    key={step.step_number}
                    className={`step${isActive ? " is-active" : ""}${step.ai_derived ? " is-ai" : ""}`}
                  >
                    <span className="step-number" aria-hidden="true">
                      {step.step_number}
                    </span>
                    <div className="step-body">
                      {/* 1. What the step does */}
                      <p className="step-text">
                        <RichText text={step.text} />
                      </p>

                      {/* 2. The formula */}
                      {step.formula && (
                        <div className="step-formula">
                          <span className="math-label">Formula</span>
                          <MathBlock latex={step.formula} />
                        </div>
                      )}

                      {/* 3. The working, line by line, in a highlighted block */}
                      {step.work.length > 0 && (
                        <div className="work-block" aria-label="Working">
                          {step.work.map((line, index) => (
                            <MathBlock key={index} latex={line} />
                          ))}
                        </div>
                      )}

                      {/* 4. The result */}
                      {step.result && (
                        <p className="step-result">
                          <span className="math-label">Result:</span> <RichText text={step.result} />
                        </p>
                      )}

                      {/* 5. Why (smaller, secondary) */}
                      <p className="step-reason">
                        <strong>Why:</strong> <RichText text={step.reason} />
                      </p>

                      {/* 6. For AI-derived steps: the slide text the method comes from */}
                      {source && (
                        <blockquote className="step-source">
                          <span className="math-label">Source, page {step.page_number}:</span>{" "}
                          “{source}”
                        </blockquote>
                      )}

                      <div className="step-footer">
                        <button
                          type="button"
                          className="page-link"
                          aria-pressed={isActive && !stepSlideHidden}
                          onClick={() => toggleSlideFor(step.step_number)}
                        >
                          {source ? `Method on page ${step.page_number}` : `Page ${step.page_number}`}
                        </button>
                        {step.ai_derived ? (
                          <span className="badge-ai">AI-derived</span>
                        ) : (
                          !step.quote_verified && (
                            <span className="unverified-note" title={UNVERIFIED_HELP}>
                              Page reference not auto-verified
                            </span>
                          )
                        )}
                      </div>

                      {/* 7. Phone only: this step's slide, opened right here by its page button */}
                      {isActive && shownSlide && (
                        <PhoneStepSlide
                          documentId={documentId}
                          step={shownSlide}
                          open={!stepSlideHidden}
                          onHide={() => setStepSlideHidden(true)}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {problem.final_answer && (
              <div className="final-answer">
                <h2>Final answer</h2>
                <p>
                  <RichText text={problem.final_answer} />
                </p>
              </div>
            )}
          </section>
        </article>

        {/* Laptop only: the slide column beside the explanation. */}
        {(questionPage !== null || shownSlide) && (
          <SlidePanel
            documentId={documentId}
            questionPage={questionPage}
            step={shownSlide}
            stepSlideHidden={stepSlideHidden}
            onToggleStepSlide={() => setStepSlideHidden((hidden) => !hidden)}
          />
        )}
      </div>
    </Layout>
  );
}

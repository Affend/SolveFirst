import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactNode } from "react";
import { useLenis } from "lenis/react";
import { ErrorBox } from "../../../../components/ErrorBox";
import { Layout } from "../../../../components/Layout";
import { MathBlock, RichText } from "../../../../components/Math";
import { SampleBadge } from "../../../../components/SampleBadge";
import { Spinner } from "../../../../components/StatusCard";
import { PhoneQuestionSlide, PhoneStepSlide, SlidePanel, type ShownStep } from "../../../../components/SlidePanel";
import { aiStepSource, formulasUsed, problemPage } from "../../../../format";
import { useProblems } from "../../../../useProblems";

// Shown on hover over "Page reference not auto-verified".
const UNVERIFIED_HELP =
  "SolveFirst couldn't find this step's quote in the page's text, for example because the " +
  "formula on the slide is an image. Check the slide to confirm.";

// Small repeated pieces of the solution view.
const BADGE_AI =
  "inline-block rounded-full border border-app-ai-border bg-app-ai-soft px-[9px] py-px text-[0.8rem] font-bold text-app-ai";
const MATH_LABEL = "text-[0.72rem] font-bold tracking-[0.06em] text-app-muted uppercase";

/** One box of the problem statement: a small heading and its text or formulas. */
function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="app-card mb-3.5 px-[18px] py-4">
      <h2 className="app-h2 mb-1.5">{title}</h2>
      {children}
    </section>
  );
}

// white-space: keep line breaks that Gemini puts in the text.
const FIELD_TEXT = "whitespace-pre-line";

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
    <Link to="/documents/$documentId" params={{ documentId }} className="mb-[18px] inline-block font-semibold text-app-link no-underline">
      ← All problems
    </Link>
  );

  if (state.status === "loading") {
    return (
      <Layout wide>
        <div className="flex items-center gap-3" role="status">
          <Spinner />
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
        <div className="app-notice">
          <p className="mb-3">We couldn't find this problem in the deck.</p>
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
      {/* minmax(0, ...): never wider than the screen. Without it, the widest equation stretches the
          whole page on a phone; long equations scroll sideways inside their own box instead. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] min-[900px]:items-start">
        <article>
          <p className="app-eyebrow">
            Problem {problem.position}
            {problemPage(problem) !== null && ` · from page ${problemPage(problem)}`}
          </p>
          <h1 className="app-h1 mb-3">{problem.title}</h1>
          {state.data.is_sample && (
            <p className="-mt-1 mb-3.5">
              <SampleBadge />
            </p>
          )}
          {/* Phone only: the question's slide, folded away until the student taps Show. */}
          {questionPage !== null && (
            <PhoneQuestionSlide key={problem.id} documentId={documentId} pageNumber={questionPage} />
          )}

          <Field title="Given">
            <p className={FIELD_TEXT}>
              <RichText text={problem.given} />
            </p>
          </Field>
          <Field title="Asked">
            <p className={FIELD_TEXT}>
              <RichText text={problem.asked} />
            </p>
          </Field>
          <Field title="Concept">
            <p className={FIELD_TEXT}>
              <RichText text={problem.concept} />
            </p>
          </Field>
          {/* The equations the steps below use, as a quick overview before the working. */}
          {formulas.length > 0 && (
            <Field title="Formulas used">
              {/* One equation per row, under the problem's Concept. */}
              <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                {formulas.map((formula) => (
                  <MathBlock key={formula} latex={formula} />
                ))}
              </div>
            </Field>
          )}

          <section>
            <h2 className="app-h2 mt-[26px] mb-3">Steps</h2>
            {hasAiSteps && (
              <p
                className="mb-3 rounded-card border border-app-ai-border bg-app-ai-soft px-3.5 py-3 text-[0.95rem]"
                role="note"
              >
                <span className={BADGE_AI}>AI-derived</span> steps are not shown in the slides.
                SolveFirst added them to complete the solution, so check them against your notes or
                with your lecturer. Where the slides explain the method, the step links to that page.
              </p>
            )}
            {/* minmax(0, ...) again: never wider than the screen (see the layout above). */}
            <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
              {problem.steps.map((step) => {
                const isActive = step.step_number === activeStep;
                const source = aiStepSource(step); // the slide text an AI-derived step is based on
                return (
                  <li
                    key={step.step_number}
                    className={cn(
                      "flex gap-3.5 rounded-card border bg-app-surface p-4 transition-[border-color,box-shadow] duration-150",
                      isActive
                        ? "border-app-accent shadow-[0_0_0_1px_var(--color-app-accent),0_8px_30px_rgb(79_124_255/0.25)]"
                        : "border-app-border",
                      // AI-derived steps get an amber left edge (the active glow wins over it).
                      step.ai_derived && "border-l-4",
                      step.ai_derived && !isActive && "border-l-app-ai-border",
                    )}
                  >
                    <span className="app-number grid flex-none" aria-hidden="true">
                      {step.step_number}
                    </span>
                    <div className="min-w-0">
                      {/* 1. What the step does */}
                      <p className={cn(FIELD_TEXT, "mb-2 font-semibold")}>
                        <RichText text={step.text} />
                      </p>

                      {/* 2. The formula */}
                      {step.formula && (
                        <div className="mb-2.5">
                          <span className={MATH_LABEL}>Formula</span>
                          <MathBlock latex={step.formula} />
                        </div>
                      )}

                      {/* 3. The working, line by line, in a highlighted block */}
                      {step.work.length > 0 && (
                        <div
                          className="mb-2.5 grid grid-cols-[minmax(0,1fr)] gap-1 rounded-[10px] border border-[rgb(109_139_255/0.35)] bg-[rgb(79_124_255/0.1)] px-3.5 py-2.5"
                          aria-label="Working"
                        >
                          {step.work.map((line, index) => (
                            <MathBlock key={index} latex={line} />
                          ))}
                        </div>
                      )}

                      {/* 4. The result */}
                      {step.result && (
                        <p className="mb-2 font-bold">
                          <span className={MATH_LABEL}>Result:</span> <RichText text={step.result} />
                        </p>
                      )}

                      {/* 5. Why (smaller, secondary) */}
                      <p className={cn(FIELD_TEXT, "mb-3 text-[0.88rem] text-app-muted")}>
                        <strong className="text-app-text">Why:</strong> <RichText text={step.reason} />
                      </p>

                      {/* 6. For AI-derived steps: the slide text the method comes from */}
                      {source && (
                        <blockquote className={cn(FIELD_TEXT, "mb-3 rounded-[6px] border-l-[3px] border-app-ai-border bg-app-ai-soft px-3 py-2 text-[0.88rem]")}>
                          <span className={MATH_LABEL}>Source, page {step.page_number}:</span>{" "}
                          “{source}”
                        </blockquote>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="cursor-pointer rounded-full border border-app-accent bg-transparent px-3.5 py-1 text-[0.9rem] font-bold text-app-link hover:bg-[rgb(79_124_255/0.12)] aria-pressed:border-transparent aria-pressed:bg-brand-gradient aria-pressed:text-white"
                          aria-pressed={isActive && !stepSlideHidden}
                          onClick={() => toggleSlideFor(step.step_number)}
                        >
                          {source ? `Method on page ${step.page_number}` : `Page ${step.page_number}`}
                        </button>
                        {step.ai_derived ? (
                          <span className={BADGE_AI}>AI-derived</span>
                        ) : (
                          !step.quote_verified && (
                            <span
                              className="cursor-help border-b border-dotted border-app-muted text-[0.8rem] text-app-muted"
                              title={UNVERIFIED_HELP}>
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
              <div className="app-gradient-border mt-4 rounded-card px-[18px] py-4">
                <h2 className="app-h2 mb-1.5">Final answer</h2>
                <p className="text-[1.1rem] font-bold">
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

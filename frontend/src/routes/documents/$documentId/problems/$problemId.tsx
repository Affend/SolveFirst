import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, FileText, Info, Sparkles } from "lucide-react";
import { cn } from "cn";
import { useLenis } from "lenis/react";
import { MathBlock, RichText } from "../../../../components/Math";
import { InlineStepSlide, SourcePanel, type ShownStep, type SlideTab } from "../../../../components/SlidePanel";
import { WorkspaceLayout } from "../../../../components/WorkspaceLayout";
import { monoLabel, notice, secondaryButton, textLink } from "../../../../components/workspace-ui";
import { aiStepSource, countAiDerived, formulasUsed, problemPage } from "../../../../format";
import type { Problem, ProblemsResult, Step } from "../../../../types";
import { documentTitle } from "../../../../useMyDocuments";
import { useProblems } from "../../../../useProblems";

// Shown on hover over "Page reference not auto-verified".
const UNVERIFIED_HELP =
  "SolveFirst couldn't find this step's quote in the page's text, for example because the " +
  "formula on the slide is an image. Check the slide to confirm.";

// A card of the solution column.
const CARD = "flex flex-col rounded-xl border border-db-border bg-db-surface p-5 min-[1200px]:p-7";
const BODY = "text-[16px] leading-[1.65] min-[1200px]:text-[17px] text-db-body whitespace-pre-line"; // keeps Gemini's line breaks
const BADGE = "inline-flex rounded-md bg-db-tile px-2.5 py-1.5 text-[13px] leading-[1.2] font-semibold text-db-accent";
const WARN = "text-[13.5px] leading-[1.4] font-medium text-db-warn";
// The mono labels of this page: one size up from the other screens, as the text here is read closely.
const LABEL = cn(monoLabel, "text-[12px] min-[1200px]:text-[13px]");

/** "01", "02": the numbers of the examples and the steps. */
const twoDigits = (n: number) => String(n).padStart(2, "0");

export const Route = createFileRoute("/documents/$documentId/problems/$problemId")({
  component: SolutionPage,
});

function SolutionPage() {
  const params = Route.useParams();
  const { documentId } = params;
  const problemId = Number(params.problemId);
  const { state, retry } = useProblems(documentId);

  // Start at the top when opening a problem (coming from a scrolled list). Through Lenis, so a
  // smooth scroll still under way cannot pull the page back down.
  const lenis = useLenis();
  useEffect(() => {
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo(0, 0);
  }, [problemId, lenis]);

  const data = state.status === "ready" ? state.data : null;
  const problem = data?.problems.find((p) => p.id === problemId);
  const deckTitle = data ? documentTitle(data.filename) : null;

  return (
    <WorkspaceLayout
      current={data?.is_sample ? "sample-decks" : "study-guides"}
      title="Worked solution"
      wide
      crumbs={[
        data?.is_sample
          ? { key: "list", node: <Link to="/sample-decks" className="hover:text-db-text">Sample decks</Link> }
          : { key: "list", node: <Link to="/study-guides" className="hover:text-db-text">My study guides</Link> },
        ...(deckTitle
          ? [{
              key: "deck",
              node: (
                <Link to="/documents/$documentId" params={{ documentId }} className="hover:text-db-text">
                  {deckTitle}
                </Link>
              ),
            }]
          : []),
      ]}
    >
      <Link to="/documents/$documentId" params={{ documentId }} className={cn(textLink, "self-start")}>
        <ArrowLeft size={15} aria-hidden="true" />
        Back to example problems
      </Link>

      {state.status === "loading" && (
        <p className="text-[14px] text-db-muted" role="status">
          Loading the worked solution…
        </p>
      )}
      {state.status === "error" && (
        <PageMessage title="The worked solution did not load" detail={state.error.message}>
          <button type="button" className={cn(secondaryButton, "cursor-pointer")} onClick={retry}>
            Try again
          </button>
        </PageMessage>
      )}
      {data && !problem && (
        <PageMessage title="We couldn't find this problem" detail="It is not in this deck any more. Open the list to pick another example." />
      )}
      {data && problem && <WorkedSolution key={problem.id} documentId={documentId} data={data} problem={problem} />}
    </WorkspaceLayout>
  );
}

function WorkedSolution({ documentId, data, problem }: { documentId: string; data: ProblemsResult; problem: Problem }) {
  // The step whose page link was clicked last (null = none yet), and whether its slide is open.
  // From 900px the slide opens in the Source slides panel; on phones right under the step.
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [tab, setTab] = useState<SlideTab>("question");

  const questionPage = problemPage(problem);
  const formulas = formulasUsed(problem);
  const aiCount = countAiDerived(problem);
  const shownStep = problem.steps.find((step) => step.step_number === activeStep);
  const shownSlide: ShownStep | null = shownStep
    ? { number: shownStep.step_number, page: shownStep.page_number, isMethod: aiStepSource(shownStep) !== null }
    : null;

  // A step's page link opens its slide, or closes it again when that slide is already open.
  function toggleSlideFor(stepNumber: number) {
    if (stepNumber === activeStep && tab === "step") {
      setTab("question");
    } else {
      setActiveStep(stepNumber);
      setTab("step");
    }
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className={LABEL}>
          {problem.ai_generated ? "AI PRACTICE EXAMPLE" : `EXAMPLE ${twoDigits(problem.position)}`} / WORKED SOLUTION
        </p>
        <h1 className="text-[28px] leading-[1.2] font-bold tracking-[-0.03em] [word-break:break-word] min-[900px]:text-[40px] min-[1200px]:text-[44px]">
          {problem.title}
        </h1>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-db-muted min-[1200px]:text-[15px]">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <FileText size={15} aria-hidden="true" className="flex-none" />
            <span className="truncate">{data.filename}</span>
          </span>
          {questionPage !== null && (
            <span>
              · {problem.ai_generated ? "based on page" : "page"} {questionPage}
            </span>
          )}
          {problem.ai_generated && (
            <span className={cn(BADGE, "items-center gap-1.5")}>
              <Sparkles size={13} aria-hidden="true" />
              AI-made
            </span>
          )}
          {data.is_sample && (
            <span className={BADGE} title="Processed earlier and saved. Opening it doesn't call the AI.">
              Stored sample
            </span>
          )}
        </p>
      </div>

      {problem.ai_generated ? (
        <p className={cn(notice, "min-[1200px]:text-[15px]")} role="note">
          <Info size={17} aria-hidden="true" className="mt-[3px] flex-none text-db-accent" />
          <span>
            SolveFirst wrote this practice example
            {questionPage !== null && ` from the slide on page ${questionPage}`}. It isn't in the slides, so
            every step is AI-derived. Check it against your notes or with your lecturer.
          </span>
        </p>
      ) : aiCount > 0 && (
        <p className={cn(notice, "min-[1200px]:text-[15px]")} role="note">
          <Info size={17} aria-hidden="true" className="mt-[3px] flex-none text-db-accent" />
          <span>
            SolveFirst added {aiCount === 1 ? "one step" : `${aiCount} steps`} that the slides don't show,
            to complete the solution. Check AI-derived steps against your notes or with your lecturer.
          </span>
        </p>
      )}

      {/* minmax(0, ...): never wider than the screen. Without it, the widest equation stretches the
          page on a phone; long equations scroll sideways inside their own box instead. On phones
          the slide panel comes first, under the title, so the question's slide is close at hand. */}
      {/* The slide column grows with the screen (42%, from 340 to 820px) so the slide stays readable. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 min-[900px]:grid-cols-[minmax(0,1fr)_clamp(340px,42%,820px)] min-[900px]:items-start min-[1200px]:gap-7">
        <div className="flex min-w-0 flex-col gap-5 max-[899px]:order-2">
          <section className={cn(CARD, "gap-4")} aria-label="Problem setup">
            <SetupField label="GIVEN" text={problem.given} />
            <SetupField label="ASKED" text={problem.asked} />
            <SetupField label="CONCEPT" text={problem.concept} />
            {formulas.length > 0 && (
              <div className="flex flex-col gap-1">
                <h2 className={LABEL}>FORMULAS USED</h2>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2 text-[19px] text-db-text min-[1200px]:text-[21px]">
                  {formulas.map((formula) => (
                    <MathBlock key={formula} latex={formula} />
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className={cn(CARD, "gap-4")} aria-labelledby="steps-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="steps-heading" className="text-[22px] leading-[1.3] font-bold tracking-[-0.01em] min-[1200px]:text-[24px]">
                Numbered steps
              </h2>
              {aiCount > 0 && <span className={BADGE}>{aiCount} AI-derived</span>}
            </div>
            <ol className="flex flex-col">
              {problem.steps.map((step) => (
                <StepItem
                  key={step.step_number}
                  step={step}
                  open={step.step_number === activeStep && tab === "step"}
                  onToggleSlide={() => toggleSlideFor(step.step_number)}
                >
                  {step.step_number === activeStep && tab === "step" && shownSlide && (
                    <InlineStepSlide documentId={documentId} step={shownSlide} onClose={() => setTab("question")} />
                  )}
                </StepItem>
              ))}
            </ol>
          </section>

          <section className={cn(CARD, "gap-2 border-db-line")} aria-labelledby="final-answer-heading">
            <h2 id="final-answer-heading" className={LABEL}>
              FINAL ANSWER
            </h2>
            {problem.final_answer ? (
              <p className="text-[18px] leading-[1.55] font-semibold text-db-text min-[1200px]:text-[20px]">
                <RichText text={problem.final_answer} />
              </p>
            ) : (
              <p className={BODY}>
                {problem.ai_generated
                  ? "This example has no final answer line. The last step above holds the result."
                  : "The slides don't state a final answer for this example. The last step above holds the result."}
              </p>
            )}
          </section>
        </div>

        {/* self-stretch: as tall as the solution, so the sticky panel has room to stay in view. */}
        <div className="min-w-0 max-[899px]:order-1 min-[900px]:self-stretch">
          <SourcePanel
            documentId={documentId}
            filename={data.filename}
            questionPage={questionPage}
            isAiExample={problem.ai_generated}
            step={shownSlide}
            tab={tab}
            onTabChange={setTab}
          />
        </div>
      </div>

      <ExamplePager documentId={documentId} problems={data.problems} current={problem} />
    </>
  );
}

/** The examples in the order of the deck page: the slide examples first, then the AI practice examples. */
function deckOrder(problems: Problem[]) {
  return [...problems.filter((p) => !p.ai_generated), ...problems.filter((p) => p.ai_generated)];
}

/** Links to the previous and the next example, so a student can go through the deck in order. */
function ExamplePager({ documentId, problems, current }: { documentId: string; problems: Problem[]; current: Problem }) {
  const ordered = deckOrder(problems);
  const index = ordered.findIndex((p) => p.id === current.id);
  const previous = index > 0 ? ordered[index - 1] : null;
  const next = index >= 0 && index < ordered.length - 1 ? ordered[index + 1] : null;
  if (!previous && !next) return null;

  return (
    <nav aria-label="Other examples" className="flex flex-col gap-3 border-t border-db-border pt-5 min-[1200px]:pt-7">
      <p className={cn(LABEL, "text-db-muted")}>
        EXAMPLE {index + 1} OF {ordered.length}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 min-[600px]:grid-cols-2 min-[1200px]:gap-4">
        {previous && <PagerLink documentId={documentId} problem={previous} direction="previous" />}
        {next && <PagerLink documentId={documentId} problem={next} direction="next" />}
      </div>
    </nav>
  );
}

function PagerLink({ documentId, problem, direction }: { documentId: string; problem: Problem; direction: "previous" | "next" }) {
  const isNext = direction === "next";
  const Arrow = isNext ? ArrowRight : ArrowLeft;
  return (
    <Link
      to="/documents/$documentId/problems/$problemId"
      params={{ documentId, problemId: String(problem.id) }}
      rel={isNext ? "next" : "prev"}
      className={cn(
        "group/pager flex min-h-[88px] items-center gap-3.5 rounded-xl border border-db-border bg-db-surface p-4 transition-[border-color] duration-150 ease-[ease] hover:border-db-line motion-reduce:transition-none min-[1200px]:p-5",
        isNext ? "flex-row-reverse text-right min-[600px]:col-start-2" : "text-left",
      )}
    >
      <span
        className={cn(
          "grid size-[38px] flex-none place-items-center rounded-lg text-db-text",
          isNext ? "bg-db-primary group-hover/pager:bg-db-primary-hover" : "bg-db-tile text-db-accent",
        )}
        aria-hidden="true"
      >
        <Arrow
          size={17}
          className={cn(
            "transition-transform duration-150 ease-[ease] motion-reduce:transition-none",
            isNext ? "group-hover/pager:translate-x-0.5" : "group-hover/pager:-translate-x-0.5",
          )}
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
        <span className={LABEL}>{isNext ? "NEXT EXAMPLE" : "PREVIOUS EXAMPLE"}</span>
        <span className="line-clamp-2 text-[16px] leading-[1.3] font-[650] text-db-text [word-break:break-word] min-[1200px]:text-[17px]">
          {problem.ai_generated && <Sparkles size={14} aria-label="AI practice example" className="mr-1.5 inline align-[-1px] text-db-accent" />}
          {problem.title}
        </span>
      </span>
    </Link>
  );
}

/** One part of the problem setup: a small mono label and its text. */
function SetupField({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className={LABEL}>{label}</h2>
      <p className={BODY}>
        <RichText text={text} />
      </p>
    </div>
  );
}

interface StepItemProps {
  step: Step;
  open: boolean; // its slide is open
  onToggleSlide: () => void;
  children: ReactNode; // the slide, on phones
}

/** One numbered step: what it does, its formula and working, the result and why. */
function StepItem({ step, open, onToggleSlide, children }: StepItemProps) {
  const source = aiStepSource(step); // the slide text an AI-derived step is based on
  return (
    <li className="flex gap-4 border-t border-db-border py-5 last:pb-0">
      <span className={cn(LABEL, "w-[24px] flex-none pt-[5px]")} aria-hidden="true">
        {twoDigits(step.step_number)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <p className="text-[17px] leading-[1.5] font-[650] whitespace-pre-line text-db-text min-[1200px]:text-[19px]">
          <RichText text={step.text} />
        </p>

        {step.formula && (
          <div className="text-[18px] text-db-text min-[1200px]:text-[20px]">
            <MathBlock latex={step.formula} />
          </div>
        )}

        {step.work.length > 0 && (
          <div
            className="my-0.5 grid grid-cols-[minmax(0,1fr)] gap-1.5 rounded-lg border border-db-border bg-db-well px-4 py-3 text-[18px] text-db-text min-[1200px]:px-5 min-[1200px]:py-4 min-[1200px]:text-[20px]"
            aria-label="Working"
          >
            {step.work.map((line, index) => (
              <MathBlock key={index} latex={line} />
            ))}
          </div>
        )}

        {step.result && (
          <p className="text-[16px] leading-[1.55] font-semibold text-db-text min-[1200px]:text-[17px]">
            <span className="text-db-accent">Result:</span> <RichText text={step.result} />
          </p>
        )}

        <p className={BODY}>
          <RichText text={step.reason} />
        </p>

        {source && (
          <blockquote className="rounded-md border-l-2 border-db-warn bg-db-well px-4 py-3 text-[14.5px] leading-[1.6] min-[1200px]:text-[15px] whitespace-pre-line text-db-body">
            Based on page {step.page_number}: “{source}”
          </blockquote>
        )}

        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <button
            type="button"
            className="cursor-pointer rounded-md border border-db-line px-3 py-1.5 text-[14px] font-semibold text-db-accent transition-colors duration-150 hover:border-db-line-hover hover:bg-db-tile aria-pressed:border-db-primary aria-pressed:bg-db-tile motion-reduce:transition-none"
            aria-pressed={open}
            onClick={onToggleSlide}
          >
            {source ? `Method on page ${step.page_number}` : `Page ${step.page_number}`}
          </button>
          {step.ai_derived ? (
            <span className={WARN}>AI-derived · not shown in the slides</span>
          ) : (
            !step.quote_verified && (
              <span className={cn(WARN, "cursor-help border-b border-dotted border-db-warn/60")} title={UNVERIFIED_HELP}>
                Page reference not auto-verified
              </span>
            )
          )}
        </div>

        {children}
      </div>
    </li>
  );
}

/** A message in place of the solution: it did not load, or the problem is not in the deck. */
function PageMessage({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[11px] border border-db-border bg-db-surface p-[18px]" role="alert">
      <h1 className="text-[18px] font-bold">{title}</h1>
      <p className="text-[13px] leading-normal text-db-muted">{detail}</p>
      {children}
    </div>
  );
}

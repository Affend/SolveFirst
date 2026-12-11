import { useState } from "react";
import { FileText, X } from "lucide-react";
import { cn } from "cn";
import { pageImageUrl } from "../api";
import { iconTile, monoLabel } from "./workspace-ui";

export interface ShownStep {
  number: number;
  page: number;
  isMethod: boolean; // an AI-derived step whose slide explains the method it applies
}

export type SlideTab = "question" | "step";

interface SourcePanelProps {
  documentId: string;
  filename: string;
  questionPage: number | null; // the page where the problem is stated (null only for very old data)
  isAiExample?: boolean; // an AI practice example: questionPage is the slide it is based on
  step: ShownStep | null; // the step whose page link was clicked last
  tab: SlideTab;
  onTabChange: (tab: SlideTab) => void;
}

// The small pill tabs at the top of the panel. The open tab is filled.
const TAB =
  "cursor-pointer rounded-md px-3 py-1.5 text-[14px] leading-[1.2] font-semibold text-db-muted transition-colors duration-150 hover:text-db-text disabled:cursor-default disabled:opacity-60 disabled:hover:text-db-muted aria-selected:bg-db-tile aria-selected:text-db-accent motion-reduce:transition-none";

// The dark box that holds a slide image or the "unavailable" message.
const SLIDE_BOX = "rounded-lg border border-db-border bg-db-well";

/**
 * "Source slides": the original slide next to the solution, so the student can check it. One tab
 * shows the question's slide, the other the slide of the step whose page link was clicked last.
 * From 900px it is a column that stays in view while the solution scrolls.
 */
export function SourcePanel({
  documentId,
  filename,
  questionPage,
  isAiExample = false,
  step,
  tab,
  onTabChange,
}: SourcePanelProps) {
  const shownPage = tab === "step" && step ? step.page : questionPage;

  return (
    // data-lenis-prevent: the column scrolls by itself when taller than the window, so the
    // page's smooth scrolling leaves the wheel to it.
    <aside
      className="flex flex-col gap-3.5 rounded-xl border border-db-border bg-db-surface p-4 min-[900px]:sticky min-[1200px]:p-6 min-[900px]:top-[90px] min-[900px]:max-h-[calc(100vh-114px)] min-[900px]:overflow-y-auto"
      aria-labelledby="source-slides-heading"
      data-lenis-prevent
    >
      <h2 id="source-slides-heading" className="text-[22px] leading-[1.3] font-bold tracking-[-0.01em] min-[1200px]:text-[24px]">
        Source slides
      </h2>

      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Slide to show">
        <button
          type="button"
          role="tab"
          className={TAB}
          aria-selected={tab === "question"}
          onClick={() => onTabChange("question")}
        >
          {isAiExample ? "Based-on slide" : "Question slide"}
        </button>
        <button
          type="button"
          role="tab"
          className={TAB}
          aria-selected={tab === "step" && step !== null}
          disabled={step === null}
          onClick={() => onTabChange("step")}
        >
          {step ? `Step ${String(step.number).padStart(2, "0")} slide` : "Step slides"}
        </button>
      </div>

      <div role="tabpanel">
        {shownPage === null ? (
          <SlideUnavailable filename={filename} />
        ) : (
          // key: a new page shows its loading placeholder again.
          <SlideImage key={shownPage} documentId={documentId} pageNumber={shownPage} />
        )}
      </div>

      {shownPage === null ? (
        <p className="text-[14px] font-semibold text-db-warn">No page reference to verify</p>
      ) : (
        <p className="text-[14px] font-semibold text-db-accent">
          {tab === "step" && step ? stepCaption(step) : `${isAiExample ? "Example based on" : "Question"} · page ${shownPage}`}
        </p>
      )}
      <p className="text-[15px] leading-[1.6] text-db-body">
        {step === null
          ? "Use a step's page link to check its original slide alongside the solution."
          : "Each step's page link opens its slide here, so you can check it against the working."}
      </p>
    </aside>
  );
}

interface InlineStepSlideProps {
  documentId: string;
  step: ShownStep;
  onClose: () => void;
}

/** Phone only: a step's slide, opened right under the step by its page link. */
export function InlineStepSlide({ documentId, step, onClose }: InlineStepSlideProps) {
  return (
    <div className="mt-1.5 flex flex-col gap-2 animate-app-slide-in min-[900px]:hidden motion-reduce:animate-none">
      <div className="flex items-center justify-between gap-2">
        <span className={monoLabel}>{stepCaption(step).toUpperCase()}</span>
        <button
          type="button"
          className="inline-flex size-[30px] cursor-pointer items-center justify-center rounded-md text-db-muted hover:bg-db-tile hover:text-db-text"
          aria-label="Close slide"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <SlideImage documentId={documentId} pageNumber={step.page} />
    </div>
  );
}

function stepCaption(step: ShownStep): string {
  const number = String(step.number).padStart(2, "0");
  return step.isMethod ? `Step ${number} · method on page ${step.page}` : `Step ${number} · page ${step.page}`;
}

function SlideUnavailable({ filename }: { filename: string }) {
  return (
    <div className={cn(SLIDE_BOX, "flex h-[164px] flex-col items-center justify-center gap-[9px] px-4 text-center")}>
      <span className={cn(iconTile, "size-9 rounded-lg")}>
        <FileText size={17} aria-hidden="true" />
      </span>
      <span className="text-[13px] font-semibold">Original slide unavailable</span>
      <span className="max-w-full truncate text-[12px] text-db-muted">{filename}</span>
    </div>
  );
}

/** One page of the uploaded PDF as an image: a soft placeholder while loading, then a fade-in. */
function SlideImage({ documentId, pageNumber }: { documentId: string; pageNumber: number }) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");

  if (status === "failed") {
    return (
      <div className={cn(SLIDE_BOX, "flex min-h-[120px] items-center justify-center px-4 py-6 text-center")}>
        <p className="text-[13px] text-db-muted">
          Page {pageNumber} could not be loaded. Check that the backend is running.
        </p>
      </div>
    );
  }
  return (
    <div
      className={cn(
        SLIDE_BOX,
        "relative overflow-hidden p-1.5",
        status === "loading" && "aspect-[16/10] animate-app-shimmer bg-app-shimmer motion-reduce:animate-none",
      )}
      aria-busy={status === "loading"}
    >
      <img
        src={pageImageUrl(documentId, pageNumber)}
        alt={`Page ${pageNumber} of the uploaded slides`}
        className={cn(
          "block h-auto w-full rounded-[5px] bg-white transition-opacity duration-300 motion-reduce:transition-none",
          status === "loading" ? "absolute opacity-0" : "opacity-100",
        )}
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("failed")}
      />
    </div>
  );
}

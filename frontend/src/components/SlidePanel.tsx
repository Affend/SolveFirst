import { useState, type ReactNode } from "react";
import { cn } from "cn";
import { pageImageUrl } from "../api";

export interface ShownStep {
  number: number;
  page: number;
  isMethod: boolean; // an AI-derived step whose slide explains the method it applies
}

interface SlidePanelProps {
  documentId: string;
  questionPage: number | null; // the page where the problem is stated (null only for very old data)
  step: ShownStep | null; // the step whose page button was clicked
  stepSlideHidden: boolean;
  onToggleStepSlide: () => void;
}

/**
 * Laptop only: the slide column beside the explanation, staying in view while scrolling. The
 * question's slide is always on top; below it the slide of the step the student clicked (its
 * working or the method it is based on), which folds away with Hide and comes back with Show.
 * On phones this column is hidden: PhoneQuestionSlide and PhoneStepSlide open the slides
 * inside the page instead.
 */
export function SlidePanel({ documentId, questionPage, step, stepSlideHidden, onToggleStepSlide }: SlidePanelProps) {
  // A second slide only when the step is on another page than the question.
  const stepOnOtherPage = step !== null && step.page !== questionPage;
  const showsTwo = stepOnOtherPage && !stepSlideHidden && questionPage !== null;

  return (
    // data-lenis-prevent: the column scrolls by itself when taller than the window, so the
    // page's smooth scrolling leaves the wheel to it.
    // data-two: with two slides, both images shrink (see SlideImage) so they fit on screen together.
    <aside
      className="group/panel hidden min-[900px]:sticky min-[900px]:top-4 min-[900px]:flex min-[900px]:max-h-[calc(100vh-32px)] min-[900px]:flex-col min-[900px]:gap-3 min-[900px]:overflow-y-auto min-[900px]:app-card min-[900px]:p-3 min-[900px]:backdrop-blur-[10px]"
      aria-label="Slides"
      data-two={showsTwo ? "" : undefined}
      data-lenis-prevent
    >
      {questionPage !== null && (
        <SlideCard
          kind="question"
          tag="Question"
          caption={`Page ${questionPage}`}
          note={step !== null && !stepOnOtherPage ? `Step ${step.number} is on this page` : undefined}
        >
          <SlideImage documentId={documentId} pageNumber={questionPage} />
        </SlideCard>
      )}

      {step === null && (
        <p className="flex items-center gap-2.5 rounded-[14px] border border-dashed border-white/[0.18] px-3.5 py-3 text-[0.88rem] text-app-muted">
          <PointerIcon />
          <span>Click a step's page button to open its slide here, under the question.</span>
        </p>
      )}

      {step !== null && stepOnOtherPage && (
        // key: a new step's slide card slides in again.
        <SlideCard
          key={step.number}
          kind="step"
          tag={`Step ${step.number}`}
          caption={stepCaption(step)}
          collapsed={stepSlideHidden}
          onToggle={onToggleStepSlide}
        >
          <SlideImage documentId={documentId} pageNumber={step.page} />
        </SlideCard>
      )}
    </aside>
  );
}

/**
 * Phone only: the question's slide as a small card under the problem title, folded away
 * until the student taps Show. The image is fetched only once it has been opened.
 */
export function PhoneQuestionSlide({ documentId, pageNumber }: { documentId: string; pageNumber: number }) {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);

  function toggle() {
    setOpen((isOpen) => !isOpen);
    setEverOpened(true);
  }

  return (
    <div className="mb-3.5 min-[900px]:hidden">
      <SlideCard kind="question" tag="Question" caption={`Slide page ${pageNumber}`} collapsed={!open} onToggle={toggle}>
        {everOpened && <SlideImage documentId={documentId} pageNumber={pageNumber} />}
      </SlideCard>
    </div>
  );
}

interface PhoneStepSlideProps {
  documentId: string;
  step: ShownStep;
  open: boolean;
  onHide: () => void;
}

/** Phone only: a step's slide, opened right under the step by its page button. */
export function PhoneStepSlide({ documentId, step, open, onHide }: PhoneStepSlideProps) {
  return (
    // A step's slide on a phone: under the step's buttons, using the step's full width (it reaches
    // left under the step number), folding open when it appears and closed on Hide.
    // -ml-11: 44px = step number (30px) + the gap beside it (14px).
    <div
      className={cn(
        "mt-3 -ml-11 animate-app-fold-open min-[900px]:hidden motion-reduce:animate-none",
        foldClass(!open),
      )}
      inert={!open}
    >
      <div className="min-h-0 overflow-hidden">
        <SlideCard kind="step" tag={`Step ${step.number}`} caption={stepCaption(step)} onToggle={onHide}>
          <SlideImage documentId={documentId} pageNumber={step.page} />
        </SlideCard>
      </div>
    </div>
  );
}

/** The fold: animating the grid row from 1fr to 0fr slides the content closed smoothly. */
function foldClass(collapsed: boolean): string {
  return cn(
    "grid [transition:grid-template-rows_0.3s_ease,opacity_0.25s_ease] motion-reduce:[transition:none]",
    collapsed ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
  );
}

function stepCaption(step: ShownStep): string {
  return step.isMethod ? `Method · page ${step.page}` : `Page ${step.page}`;
}

interface SlideCardProps {
  kind: "question" | "step";
  tag: string;
  caption: string;
  note?: string;
  collapsed?: boolean;
  onToggle?: () => void; // shows the Hide / Show button
  children: ReactNode;
}

/** One slide with its header. A card with onToggle can fold its slide away, animated. */
function SlideCard({ kind, tag, caption, note, collapsed = false, onToggle, children }: SlideCardProps) {
  return (
    <section
      className={cn(
        "rounded-[14px] border bg-white/[0.03] p-3 transition-[border-color,box-shadow] duration-[250ms] motion-reduce:transition-none",
        // The step's slide glows like the active step on the left, so the two belong together.
        kind === "step"
          ? "animate-app-slide-in border-[rgb(109_139_255/0.55)] shadow-[0_8px_28px_rgb(79_124_255/0.18)] motion-reduce:animate-none"
          : "border-app-border",
      )}
      aria-label={`${tag}, ${caption}`}
    >
      <header className="flex min-h-[30px] flex-wrap items-center gap-2">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[0.75rem] font-extrabold tracking-[0.04em] uppercase",
            kind === "question"
              ? "bg-brand-gradient text-white"
              : "border border-app-accent bg-[rgb(79_124_255/0.14)] text-app-link",
          )}
        >
          {tag}
        </span>
        <span className="text-[0.88rem] font-semibold text-app-muted">{caption}</span>
        {note && <span className="text-[0.8rem] text-app-link">{note}</span>}
        {onToggle && (
          // Hide / Show: a quiet button whose arrow turns when the slide is folded away.
          <button
            type="button"
            className="group/toggle ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-app-border bg-white/[0.04] py-1 pr-2.5 pl-3 text-[0.82rem] font-semibold text-app-text transition-[background-color,border-color] duration-150 hover:border-white/25 hover:bg-white/[0.08]"
            aria-expanded={!collapsed}
            onClick={onToggle}
          >
            {collapsed ? "Show" : "Hide"}
            <ChevronIcon />
          </button>
        )}
      </header>
      {/* The slide folds to zero height when collapsed; inert keeps it out of the keyboard order
          while hidden. */}
      <div className={foldClass(collapsed)} inert={collapsed}>
        <div className="min-h-0 overflow-hidden">{children}</div>
      </div>
    </section>
  );
}

/** One page of the uploaded PDF as an image: a soft placeholder while loading, then a fade-in. */
function SlideImage({ documentId, pageNumber }: { documentId: string; pageNumber: number }) {
  const src = pageImageUrl(documentId, pageNumber);
  // Remember which image finished loading (or failed), so a new page shows the placeholder again.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isLoading = loadedSrc !== src && failedSrc !== src;

  if (failedSrc === src) {
    return (
      <p className="mt-2.5 text-[0.88rem] text-app-error">Page {pageNumber} could not be loaded. Check that the backend is running.</p>
    );
  }
  return (
    // The frame is a soft shimmering placeholder until the page has loaded.
    <div
      className={cn(
        "relative mt-2.5 flex justify-center rounded-[10px]",
        isLoading && "aspect-[16/10] animate-app-shimmer bg-app-shimmer motion-reduce:animate-none",
      )}
      aria-busy={isLoading}
    >
      <img
        src={src}
        alt={`Page ${pageNumber} of the uploaded slides`}
        // In the laptop column each slide keeps its shape and fits in the window; with two slides
        // both shrink (smoothly, see the max-height transition) to fit on screen together.
        className={cn(
          "block h-auto w-full rounded-[10px] bg-white shadow-[0_10px_30px_rgb(0_0_0/0.4)] [transition:opacity_0.35s_ease,max-height_0.3s_ease] motion-reduce:[transition:none]",
          "min-[900px]:max-h-[calc(100vh-150px)] min-[900px]:w-auto min-[900px]:max-w-full min-[900px]:group-data-[two]/panel:max-h-[calc((100vh-210px)/2)]",
          isLoading ? "absolute opacity-0" : "opacity-100",
        )}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}

function ChevronIcon() {
  return (
    <svg className="transition-transform duration-[250ms] group-aria-[expanded=false]/toggle:-rotate-90 motion-reduce:transition-none" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PointerIcon() {
  return (
    <svg className="flex-none text-app-link" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5A5.5 5.5 0 0 1 12.5 20h-1.3a5 5 0 0 1-3.9-1.9L4.6 14.7a1.5 1.5 0 0 1 2.3-1.9L9 15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

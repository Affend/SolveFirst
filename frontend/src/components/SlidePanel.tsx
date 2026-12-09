import { useState, type ReactNode } from "react";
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
    <aside className={showsTwo ? "slide-panel has-two" : "slide-panel"} aria-label="Slides" data-lenis-prevent>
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
        <p className="slide-tip">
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
    <div className="phone-slide">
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
    // The whole card folds open (on mount) and closed (Hide), see .inline-slide.
    <div className={open ? "inline-slide slide-fold" : "inline-slide slide-fold is-collapsed"} inert={!open}>
      <div className="slide-fold-inner">
        <SlideCard kind="step" tag={`Step ${step.number}`} caption={stepCaption(step)} onToggle={onHide}>
          <SlideImage documentId={documentId} pageNumber={step.page} />
        </SlideCard>
      </div>
    </div>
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
    <section className={`slide-card slide-card-${kind}`} aria-label={`${tag}, ${caption}`}>
      <header className="slide-card-header">
        <span className={`slide-tag slide-tag-${kind}`}>{tag}</span>
        <span className="slide-caption">{caption}</span>
        {note && <span className="slide-note">{note}</span>}
        {onToggle && (
          <button type="button" className="slide-toggle" aria-expanded={!collapsed} onClick={onToggle}>
            {collapsed ? "Show" : "Hide"}
            <ChevronIcon />
          </button>
        )}
      </header>
      {/* The slide folds to zero height when collapsed (see .slide-fold); inert keeps it out of
          the keyboard order while hidden. */}
      <div className={collapsed ? "slide-fold is-collapsed" : "slide-fold"} inert={collapsed}>
        <div className="slide-fold-inner">{children}</div>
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
      <p className="slide-error">Page {pageNumber} could not be loaded. Check that the backend is running.</p>
    );
  }
  return (
    <div className={isLoading ? "slide-frame is-loading" : "slide-frame"} aria-busy={isLoading}>
      <img
        src={src}
        alt={`Page ${pageNumber} of the uploaded slides`}
        className="slide-image"
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}

function ChevronIcon() {
  return (
    <svg className="slide-toggle-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PointerIcon() {
  return (
    <svg className="slide-tip-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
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

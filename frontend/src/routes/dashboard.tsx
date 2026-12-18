import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  FileText,
  FileUp,
  FolderOpen,
  Link2,
  ListOrdered,
  ScanText,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";
import { SampleAction, SampleDeckLink, SampleError } from "../components/SampleDeckLink";
import { UploadPdfButton } from "../components/UploadDialog";
import { PageIntro, WorkspaceLayout } from "../components/WorkspaceLayout";
import { formatList, useUploadLimits } from "../useUploadLimits";
import {
  cardGrid,
  iconTile,
  monoLabel,
  monoLabelMuted,
  sampleArrow,
  sampleCard,
  sampleTitle,
  sectionHeading,
  sectionTitle,
  textLink,
} from "../components/workspace-ui";
import { plural } from "../format";
import type { MyDocument, SampleDeck } from "../types";
import { documentTitle, useMyDocuments } from "../useMyDocuments";
import { SAMPLE_CARDS, useSampleDecks } from "../useSampleDecks";

const GUIDE_FEATURES: { icon: LucideIcon; title: string; detail: string }[] = [
  { icon: ScanText, title: "Problems first", detail: "Examples and exercises from your deck" },
  { icon: ListOrdered, title: "Step-by-step solutions", detail: "Given, Asked, Concept, Formulas and Work" },
  { icon: Link2, title: "Slide citations", detail: "Page previews and verification labels" },
];

// The link line at the foot of a card: "Open guide", "Open sample", "Upload slides".
const cardAction =
  "mt-auto flex items-center gap-[7px] text-[12px] font-semibold text-db-accent min-[900px]:text-[13px]";

// The dashboard shows only the newest finished guides. "View all" opens the full list.
const RECENT_GUIDE_LIMIT = 6;

/** The workspace home: start a new study guide, see your guides, or open a sample deck. */
export const Route = createFileRoute("/dashboard")({ component: DashboardPage });

function DashboardPage() {
  const samples = useSampleDecks();

  return (
    <WorkspaceLayout current="dashboard" title="Dashboard">
      <PageIntro title="Study dashboard">
        Turn your lecture slides into worked examples you can trace back to the source.
      </PageIntro>
      <CreateGuide />
      <StudyGuides />
      <SampleDecks samples={samples} />
    </WorkspaceLayout>
  );
}

function CreateGuide() {
  const limits = useUploadLimits();
  return (
    <section
      className="flex flex-col gap-6 rounded-2xl border border-[#42325c] bg-[linear-gradient(108deg,#261b3a_0%,#181424_100%)] px-5 py-[22px] min-[900px]:px-8 min-[900px]:py-7 min-[1080px]:min-h-[280px] min-[1080px]:flex-row min-[1080px]:items-center min-[1080px]:gap-10 min-[1080px]:px-10 min-[1080px]:py-9"
      aria-labelledby="create-guide-title"
    >
      <div className="flex flex-col items-start gap-3 min-[1080px]:min-w-0 min-[1080px]:flex-1 min-[1080px]:gap-4">
        <p className={monoLabel}>NEW STUDY GUIDE</p>
        <h2
          id="create-guide-title"
          className="text-[24px] leading-[1.2] font-bold tracking-[-0.024em] text-db-text min-[1080px]:text-[32px]"
        >
          Start with your lecture slides
        </h2>
        <p className="max-w-[540px] text-[14px] leading-[1.55] text-db-muted min-[900px]:text-[16px]">
          SolveFirst finds the problems already in your slides and walks through each one step by
          step. No prompting needed.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-[3px]">
          <UploadPdfButton />
          <span className="text-[12px] text-db-muted min-[900px]:text-[13px]">
            {formatList(limits.formats)} · up to {limits.max_upload_mb} MB
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-[9px] rounded-xl border border-db-line bg-[#151020] p-[15px] min-[900px]:gap-3.5 min-[900px]:p-5 min-[1080px]:flex-[0_0_400px]">
        <p className={monoLabel}>FROM SLIDE TO SOLUTION</p>
        <ul className="flex flex-col gap-[9px] min-[900px]:gap-3.5">
          {GUIDE_FEATURES.map(({ icon: Icon, title, detail }) => (
            <li key={title} className="flex items-center gap-2.5">
              <span className={cn(iconTile, "size-[33px] min-[900px]:size-10 min-[900px]:rounded-lg")}>
                <Icon size={17} aria-hidden="true" />
              </span>
              <span className="flex flex-col gap-0.5 text-[11px] leading-[1.35] text-db-muted min-[900px]:text-[13px]">
                <strong className="text-[13px] font-semibold text-db-text min-[900px]:text-[15px]">{title}</strong>
                <span>{detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function StudyGuides() {
  const { state } = useMyDocuments();
  const documents = state.status === "ready" ? state.documents : [];
  const ready = documents.filter((document) => document.status === "processed");
  const waiting = documents.length - ready.length;
  const recent = ready.slice(0, RECENT_GUIDE_LIMIT);
  // An upload card fills the empty places in the last row of three, so the row looks complete.
  const showUploadCard = recent.length % 3 !== 0;

  let title = "No study guides yet";
  let detail = "Upload lecture slides to create your first guide, or open a sample below.";
  if (state.status === "loading") {
    title = "Loading your study guides…";
    detail = "";
  } else if (state.status === "guest") {
    detail = "Sign in to keep a list of the decks you upload, or open a sample below. Guest uploads are deleted after 7 days.";
  } else if (state.status === "error") {
    title = "Your study guides did not load";
    detail = state.error.message;
  } else if (waiting > 0) {
    title = "No finished study guides yet";
    detail = `${plural(waiting, "uploaded deck")} ${waiting === 1 ? "is" : "are"} not processed yet.`;
  }

  return (
    <section className="flex flex-col gap-3 min-[900px]:gap-4" id="my-study-guides" aria-labelledby="study-guides-title">
      {/* A section title with a link on the same line: "My study guides ... View all". */}
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="study-guides-title" className={sectionTitle}>
          My study guides
        </h2>
        {documents.length > 0 && (
          <Link to="/study-guides" className={textLink}>
            <span>View all</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
      {ready.length > 0 ? (
        <ul className={cardGrid}>
          {recent.map((document) => (
            <li key={document.document_id}>
              <GuideCard document={document} />
            </li>
          ))}
          {showUploadCard && (
            // Phones show one card per row: no empty place to fill, and the Upload slides button is above.
            <li className="max-[719px]:hidden">
              <UploadCard />
            </li>
          )}
        </ul>
      ) : (
        <div
          className="flex min-h-[88px] flex-wrap items-center gap-[13px] rounded-xl border border-db-border bg-db-surface px-[18px] py-4 min-[900px]:min-h-[120px] min-[900px]:gap-4 min-[900px]:px-6"
          aria-live="polite"
        >
          <span className={cn(iconTile, "size-[38px] rounded-lg min-[900px]:size-11")}>
            <FolderOpen size={19} aria-hidden="true" />
          </span>
          <div className="flex flex-[1_1_220px] flex-col gap-1 text-[13px] text-db-muted min-[900px]:text-[14px]">
            <p className="text-[14px] font-semibold text-db-text min-[900px]:text-[16px]">{title}</p>
            {detail && <p>{detail}</p>}
          </div>
          {state.status === "guest" && (
            <Link to="/login" className={cn(textLink, "ml-auto flex-none")}>
              <span>Sign in</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

/** One finished guide: opens its list of worked problems. */
function GuideCard({ document }: { document: MyDocument }) {
  return (
    <Link
      to="/documents/$documentId"
      params={{ documentId: document.document_id }}
      className={sampleCard}
    >
      <span className="flex items-center justify-between">
        <span className={cn(iconTile, "min-[900px]:size-10 min-[900px]:rounded-lg")}>
          <FileText size={17} aria-hidden="true" />
        </span>
        <span className={monoLabelMuted}>{plural(document.page_count, "page").toUpperCase()}</span>
      </span>
      <span className={cn(sampleTitle, "line-clamp-2 wrap-anywhere")} title={document.filename}>
        {documentTitle(document.filename)}
      </span>
      <span className="text-[13px] text-db-muted min-[900px]:text-[14px]">
        {plural(document.problem_count, "example problem")}
      </span>
      <span className={cardAction}>
        <span>Open guide</span>
        <ArrowRight size={14} aria-hidden="true" className={sampleArrow} />
      </span>
    </Link>
  );
}

/** A dashed card after the guides: it opens the upload dialog for one more deck. */
function UploadCard() {
  return (
    <UploadPdfButton
      className={cn(
        sampleCard,
        "w-full border-dashed border-db-line bg-transparent text-left hover:border-db-line-hover hover:bg-db-surface",
      )}
    >
      <span className={cn(iconTile, "min-[900px]:size-10 min-[900px]:rounded-lg")}>
        <FileUp size={17} aria-hidden="true" />
      </span>
      <span className={sampleTitle}>Add another deck</span>
      <span className="text-[13px] text-db-muted min-[900px]:text-[14px]">
        Upload lecture slides to build a new guide.
      </span>
      <span className={cardAction}>
        <span>Upload slides</span>
        <ArrowRight size={14} aria-hidden="true" className={sampleArrow} />
      </span>
    </UploadPdfButton>
  );
}

function SampleDecks({ samples }: { samples: SampleDeck[] }) {
  return (
    <section className="flex flex-col gap-3 min-[900px]:gap-4" id="sample-decks" aria-labelledby="sample-decks-title">
      <div className={sectionHeading}>
        <h2 id="sample-decks-title" className={sectionTitle}>
          Sample decks
        </h2>
        <p className="text-[13px] text-db-muted min-[900px]:text-[14px]">
          Explore a ready-made study guide without uploading a file.
        </p>
      </div>
      <ul className={cardGrid}>
        {SAMPLE_CARDS.map((card) => {
          const { icon: Icon, title, description } = card;
          return (
            <li key={title}>
              <SampleDeckLink card={card} samples={samples} className={sampleCard}>
                {(state) => (
                  <>
                    <span className="flex items-center justify-between">
                      <span className={cn(iconTile, "min-[900px]:size-10 min-[900px]:rounded-lg")}>
                        <Icon size={17} aria-hidden="true" />
                      </span>
                      <span className={monoLabelMuted}>SAMPLE</span>
                    </span>
                    <span className={sampleTitle}>{title}</span>
                    <span className="line-clamp-2 text-[13px] text-db-muted min-[900px]:text-[14px]">{description}</span>
                    <SampleError state={state} />
                    <span className={cardAction}>
                      <SampleAction
                        state={state}
                        label="Open sample"
                        icon={<ArrowRight size={14} aria-hidden="true" className={sampleArrow} />}
                      />
                    </span>
                  </>
                )}
              </SampleDeckLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  FileText,
  FolderOpen,
  Link2,
  ListOrdered,
  ScanText,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { SampleDeckLink } from "../components/SampleDeckLink";
import { WorkspaceLayout } from "../components/WorkspaceLayout";
import { plural } from "../format";
import type { MyDocument, SampleDeck } from "../types";
import { documentTitle, useMyDocuments } from "../useMyDocuments";
import { findSampleDeck, SAMPLE_CARDS, useSampleDecks } from "../useSampleDecks";

const GUIDE_FEATURES: { icon: LucideIcon; title: string; detail: string }[] = [
  { icon: ScanText, title: "Problems first", detail: "Examples and exercises from your deck" },
  { icon: ListOrdered, title: "Step-by-step solutions", detail: "Given, Asked, Concept, Formulas and Work" },
  { icon: Link2, title: "Slide citations", detail: "Page previews and verification labels" },
];

// The dashboard shows only the newest finished guides. "View all" opens the full list.
const RECENT_GUIDE_LIMIT = 6;

/** The workspace home: start a new study guide, see your guides, or open a sample deck. */
export const Route = createFileRoute("/dashboard")({ component: DashboardPage });

function DashboardPage() {
  const samples = useSampleDecks();

  return (
    <WorkspaceLayout current="dashboard" title="Dashboard">
      <div className="db-intro">
        <h1>Study dashboard</h1>
        <p>Turn your lecture slides into worked examples you can trace back to the source.</p>
      </div>
      <CreateGuide />
      <StudyGuides />
      <SampleDecks samples={samples} />
    </WorkspaceLayout>
  );
}

function CreateGuide() {
  return (
    <section className="db-create" aria-labelledby="create-guide-title">
      <div className="db-create-copy">
        <p className="db-mono-label">NEW STUDY GUIDE</p>
        <h2 id="create-guide-title">Start with a lecture PDF</h2>
        <p className="db-create-description">
          SolveFirst finds the problems already in your slides and walks through each one step by
          step. No prompting needed.
        </p>
        <div className="db-create-actions">
          <Link to="/upload" className="db-button-primary">
            <Upload size={16} aria-hidden="true" />
            <span>Upload PDF</span>
          </Link>
          <span className="db-create-hint">PDF files only</span>
        </div>
      </div>
      <div className="db-includes">
        <p className="db-mono-label">FROM SLIDE TO SOLUTION</p>
        <ul>
          {GUIDE_FEATURES.map(({ icon: Icon, title, detail }) => (
            <li key={title}>
              <span className="db-icon-tile">
                <Icon size={16} aria-hidden="true" />
              </span>
              <span className="db-includes-copy">
                <strong>{title}</strong>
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

  let title = "No study guides yet";
  let detail = "Upload a lecture PDF to create your first guide, or open a sample below.";
  if (state.status === "loading") {
    title = "Loading your study guides…";
    detail = "";
  } else if (state.status === "guest") {
    detail = "Sign in to keep a list of the decks you upload, or open a sample below.";
  } else if (state.status === "error") {
    title = "Your study guides did not load";
    detail = state.error.message;
  } else if (waiting > 0) {
    title = "No finished study guides yet";
    detail = `${plural(waiting, "uploaded deck")} ${waiting === 1 ? "is" : "are"} not processed yet.`;
  }

  return (
    <section className="db-section" id="my-study-guides" aria-labelledby="study-guides-title">
      <div className="db-section-row">
        <h2 id="study-guides-title">My study guides</h2>
        {documents.length > 0 && (
          <Link to="/study-guides" className="db-text-link">
            <span>View all</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
      {ready.length > 0 ? (
        <ul className="db-guides">
          {ready.slice(0, RECENT_GUIDE_LIMIT).map((document) => (
            <li key={document.document_id}>
              <GuideCard document={document} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="db-empty" aria-live="polite">
          <span className="db-icon-tile db-icon-tile-large">
            <FolderOpen size={18} aria-hidden="true" />
          </span>
          <div className="db-empty-copy">
            <p className="db-empty-title">{title}</p>
            {detail && <p>{detail}</p>}
          </div>
          {state.status === "guest" && (
            <Link to="/login" className="db-text-link db-empty-action">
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
      className="db-sample-card db-guide-card"
    >
      <span className="db-sample-header">
        <span className="db-icon-tile">
          <FileText size={16} aria-hidden="true" />
        </span>
        <span className="db-mono-label db-sample-tag">{plural(document.page_count, "page").toUpperCase()}</span>
      </span>
      <span className="db-sample-title db-guide-title" title={document.filename}>
        {documentTitle(document.filename)}
      </span>
      <span className="db-guide-meta">{plural(document.problem_count, "example problem")}</span>
      <span className="db-sample-action">
        <span>Open guide</span>
        <ArrowRight size={14} aria-hidden="true" />
      </span>
    </Link>
  );
}

function SampleDecks({ samples }: { samples: SampleDeck[] }) {
  return (
    <section className="db-section" id="sample-decks" aria-labelledby="sample-decks-title">
      <div className="db-section-heading">
        <h2 id="sample-decks-title">Sample decks</h2>
        <p>Explore a ready-made study guide without uploading a file.</p>
      </div>
      <ul className="db-samples">
        {SAMPLE_CARDS.map((card) => {
          const { icon: Icon, title } = card;
          return (
            <li key={title}>
              <SampleDeckLink deck={findSampleDeck(card, samples)} className="db-sample-card">
                <span className="db-sample-header">
                  <span className="db-icon-tile">
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="db-mono-label db-sample-tag">SAMPLE</span>
                </span>
                <span className="db-sample-title">{title}</span>
                <span className="db-sample-action">
                  <span>Open sample</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
              </SampleDeckLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

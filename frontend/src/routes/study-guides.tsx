import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, CircleDashed, FileText, FolderOpen, LogIn, Search, Upload } from "lucide-react";
import { WorkspaceLayout } from "../components/WorkspaceLayout";
import { plural } from "../format";
import type { MyDocument } from "../types";
import { documentTitle, useMyDocuments } from "../useMyDocuments";

/** The signed-in user's uploaded decks, with a search box. Each processed deck opens its guide. */
export const Route = createFileRoute("/study-guides")({ component: StudyGuidesPage });

function StudyGuidesPage() {
  return (
    <WorkspaceLayout current="study-guides" title="My study guides">
      <div className="db-page-heading">
        <div className="db-intro">
          <h1>My study guides</h1>
          <p>Find your uploaded lecture PDFs and pick up with a worked example.</p>
        </div>
        <Link to="/upload" className="db-button-primary">
          <Upload size={16} aria-hidden="true" />
          <span>Upload PDF</span>
        </Link>
      </div>
      <GuideLibrary />
    </WorkspaceLayout>
  );
}

function GuideLibrary() {
  const { state, retry } = useMyDocuments();
  const [query, setQuery] = useState("");

  if (state.status === "loading") {
    return (
      <p className="db-library-status" role="status">
        Loading your study guides…
      </p>
    );
  }

  if (state.status === "guest") {
    return (
      <LibraryMessage
        title="Sign in to see your study guides"
        detail="Your uploads are listed here once you sign in. Guest uploads are not kept in a list."
        action={
          <Link to="/login" className="db-button-secondary">
            <LogIn size={15} aria-hidden="true" />
            <span>Sign in</span>
          </Link>
        }
      />
    );
  }

  if (state.status === "error") {
    return (
      <LibraryMessage
        title="Your study guides did not load"
        detail={state.error.message}
        action={
          <button type="button" className="db-button-secondary" onClick={retry}>
            Try again
          </button>
        }
      />
    );
  }

  const { documents } = state;
  if (documents.length === 0) {
    return (
      <LibraryMessage
        title="No study guides yet"
        detail="Upload a lecture PDF to create your first guide."
      />
    );
  }

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? documents.filter((document) => document.filename.toLowerCase().includes(needle))
    : documents;
  const countLabel = needle
    ? `${shown.length} of ${plural(documents.length, "guide")}`
    : plural(documents.length, "guide");

  return (
    <section className="db-library" aria-labelledby="library-title">
      <div className="db-library-toolbar">
        <div className="db-section-heading">
          <h2 id="library-title">Uploaded documents</h2>
          <p aria-live="polite">{countLabel}</p>
        </div>
        <label className="db-search">
          <Search size={16} aria-hidden="true" />
          <span className="db-visually-hidden">Search study guides</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title or filename"
          />
        </label>
      </div>
      <div className="db-table" role="table" aria-labelledby="library-title">
        <div className="db-table-head" role="row">
          <span className="db-mono-label" role="columnheader">DOCUMENT</span>
          <span className="db-mono-label" role="columnheader">STATUS</span>
          <span className="db-mono-label db-cell-action" role="columnheader">STUDY GUIDE</span>
        </div>
        {shown.map((document) => (
          <GuideRow key={document.document_id} document={document} />
        ))}
        {shown.length === 0 && (
          <p className="db-table-empty" role="row">
            <span role="cell">No study guides match “{query.trim()}”.</span>
          </p>
        )}
      </div>
    </section>
  );
}

function GuideRow({ document }: { document: MyDocument }) {
  const ready = document.status === "processed";
  return (
    <div className="db-table-row" role="row">
      <div className="db-document" role="cell">
        <span className="db-icon-tile db-icon-tile-doc">
          <FileText size={17} aria-hidden="true" />
        </span>
        <span className="db-document-labels">
          <span className="db-document-title">{documentTitle(document.filename)}</span>
          <span className="db-document-file">{document.filename}</span>
        </span>
      </div>
      <div role="cell">
        {ready ? (
          <span className="db-status db-status-ready">
            <Check size={13} aria-hidden="true" />
            <span>Ready</span>
          </span>
        ) : (
          <span className="db-status db-status-pending">
            <CircleDashed size={13} aria-hidden="true" />
            <span>Not processed</span>
          </span>
        )}
      </div>
      <div className="db-cell-action" role="cell">
        {ready ? (
          <Link
            to="/documents/$documentId"
            params={{ documentId: document.document_id }}
            className="db-button-row"
          >
            <span>Open guide</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        ) : (
          // The upload page finds the problems; uploading the same file again reuses this deck.
          <Link to="/upload" className="db-button-row">
            <span>Upload again</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}

function LibraryMessage({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="db-empty" role="status">
      <span className="db-icon-tile db-icon-tile-large">
        <FolderOpen size={18} aria-hidden="true" />
      </span>
      <div className="db-empty-copy">
        <p className="db-empty-title">{title}</p>
        <p>{detail}</p>
      </div>
      {action && <div className="db-empty-action">{action}</div>}
    </div>
  );
}

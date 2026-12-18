import { useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleDashed,
  FileText,
  FolderOpen,
  LoaderCircle,
  LogIn,
  RotateCw,
  Search,
} from "lucide-react";
import { cn } from "cn";
import { DeleteGuideButton } from "../components/DeleteGuideButton";
import { ElapsedTime } from "../components/ElapsedTime";
import { UploadPdfButton } from "../components/UploadDialog";
import { PageIntro, WorkspaceLayout } from "../components/WorkspaceLayout";
import {
  iconTile,
  monoLabelHead,
  rowButton,
  sectionHeading,
  sectionTitle,
  secondaryButton,
} from "../components/workspace-ui";
import { plural } from "../format";
import {
  formatDuration,
  serverStartedAt,
  startProcessing,
  useProcessingJobs,
  type ProcessingJob,
} from "../processingJobs";
import type { MyDocument } from "../types";
import { documentTitle, useMyDocuments } from "../useMyDocuments";

// The table is two lines per row on phones (document, then status and button). From 720px it is
// three columns, with the column headings above. The last column holds a button and a trash button.
const TABLE_COLUMNS =
  "grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 min-[720px]:grid-cols-[minmax(0,1fr)_185px_190px] min-[720px]:px-[18px] min-[1200px]:grid-cols-[minmax(0,1fr)_240px_230px] min-[1200px]:gap-5 min-[1200px]:px-6";
const STATUS =
  "inline-flex items-center gap-[5px] rounded-md px-2 py-[5px] text-[12px] leading-[1.2] font-semibold min-[900px]:px-2.5 min-[900px]:py-1.5 min-[900px]:text-[13px]";

/** The signed-in user's uploaded decks, with a search box. Each processed deck opens its guide. */
export const Route = createFileRoute("/study-guides")({ component: StudyGuidesPage });

function StudyGuidesPage() {
  return (
    <WorkspaceLayout current="study-guides" title="My study guides">
      <div className="flex flex-col items-start gap-4 min-[720px]:flex-row min-[720px]:items-center min-[720px]:justify-between">
        <PageIntro title="My study guides">
          Find your uploaded lecture slides and pick up with a worked example.
        </PageIntro>
        <UploadPdfButton />
      </div>
      <GuideLibrary />
    </WorkspaceLayout>
  );
}

function GuideLibrary() {
  const { state, retry } = useMyDocuments();
  const { jobs } = useProcessingJobs();
  const [query, setQuery] = useState("");
  // Decks deleted on this page. They leave the table at once, before the list loads again.
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());

  if (state.status === "loading") {
    return (
      <p className="text-[14px] text-db-muted" role="status">
        Loading your study guides…
      </p>
    );
  }

  if (state.status === "guest") {
    return (
      <LibraryMessage
        title="Sign in to see your study guides"
        detail="Your uploads are listed here once you sign in. Guest uploads are not kept in a list, and SolveFirst deletes them after 7 days."
        action={
          <Link to="/login" className={secondaryButton}>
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
          <button type="button" className={cn(secondaryButton, "cursor-pointer")} onClick={retry}>
            Try again
          </button>
        }
      />
    );
  }

  const documents = state.documents.filter((document) => !deleted.has(document.document_id));
  if (documents.length === 0) {
    return (
      <LibraryMessage
        title="No study guides yet"
        detail="Upload lecture slides to create your first guide."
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
    <section className="flex flex-col gap-3.5 min-[900px]:gap-4" aria-labelledby="library-title">
      <div className="flex flex-col gap-3 min-[720px]:flex-row min-[720px]:items-center min-[720px]:justify-between">
        <div className={sectionHeading}>
          <h2 id="library-title" className={sectionTitle}>
            Uploaded documents
          </h2>
          <p className="text-[12px] text-db-muted min-[900px]:text-[13px]" aria-live="polite">
            {countLabel}
          </p>
        </div>
        <label className="flex h-10 items-center gap-[9px] rounded-lg border border-db-border bg-db-surface px-3 text-db-muted focus-within:border-db-line-hover min-[720px]:flex-[0_0_300px] min-[900px]:h-11 min-[1200px]:flex-[0_0_380px]">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Search study guides</span>
          <input
            className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-db-text min-[900px]:text-[14px] placeholder:text-db-muted placeholder:opacity-100 focus-visible:outline-none"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by title or filename"
          />
        </label>
      </div>
      <div
        className="overflow-hidden rounded-xl border border-db-border bg-db-surface"
        role="table"
        aria-labelledby="library-title"
      >
        {/* Phones: no column headings. Each row shows the document, then its status and button. */}
        <div className={cn(TABLE_COLUMNS, "hidden h-10 items-center bg-[#1d172b] min-[720px]:grid min-[900px]:h-12")} role="row">
          <span className={monoLabelHead} role="columnheader">DOCUMENT</span>
          <span className={monoLabelHead} role="columnheader">STATUS</span>
          <span className={cn(monoLabelHead, "justify-self-end")} role="columnheader">STUDY GUIDE</span>
        </div>
        {shown.map((document) => (
          <GuideRow
            key={document.document_id}
            document={document}
            job={jobs.get(document.document_id)}
            onDeleted={() => {
              setDeleted((ids) => new Set(ids).add(document.document_id));
              retry();
            }}
          />
        ))}
        {shown.length === 0 && (
          <p className="border-t border-db-border p-[18px] text-[13px] text-db-muted" role="row">
            <span role="cell">No study guides match “{query.trim()}”.</span>
          </p>
        )}
      </div>
    </section>
  );
}

// A small line under a status: how long processing took, or why it failed.
const STATUS_NOTE = "text-[11px] leading-[1.35] text-db-muted min-[900px]:text-[12px]";

/**
 * One uploaded deck. A deck in processing shows a timer from the start the backend saved, so every
 * tab shows the same time. A deck processed in this tab also shows how long it took, or why it failed.
 */
function GuideRow({
  document,
  job,
  onDeleted,
}: {
  document: MyDocument;
  job: ProcessingJob | undefined;
  onDeleted: () => void;
}) {
  const serverStart = serverStartedAt(document.processing_started_at);
  // When the processing started, or null when none runs. A job that ended in this tab wins over a
  // list loaded before it ended.
  const processingSince =
    job?.status === "processing" ? (serverStart ?? job.startedAt) : job?.status === "done" ? null : serverStart;
  const processing = processingSince !== null;
  const failed = !processing && job?.status === "failed" && document.status !== "processed";
  const ready = !processing && (document.status === "processed" || job?.status === "done");
  return (
    <div
      className={cn(
        TABLE_COLUMNS,
        "grid items-center border-t border-db-border py-3.5 nth-2:max-[719px]:border-t-0 min-[720px]:min-h-[76px] min-[720px]:py-0 min-[900px]:min-h-[92px]",
      )}
      role="row"
    >
      <div className="col-span-2 flex min-w-0 items-center gap-3 min-[720px]:col-span-1" role="cell">
        <span className={cn(iconTile, "size-9 rounded-lg min-[900px]:size-11")}>
          <FileText size={18} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[14px] leading-[1.3] font-semibold min-[900px]:text-[16px]">
            {documentTitle(document.filename)}
          </span>
          <span className="truncate text-[12px] leading-[1.3] text-db-muted min-[900px]:text-[13px]">
            {document.filename}
          </span>
        </span>
      </div>
      {/* aria-live: a screen reader hears when the deck becomes ready or fails. */}
      <div className="flex min-w-0 flex-col items-start gap-1" role="cell" aria-live="polite">
        {processing ? (
          <span className={cn(STATUS, "bg-db-tile text-db-accent")}>
            <LoaderCircle size={13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
            <span>Processing</span>
            {/* The timer is not read out every second. */}
            <span aria-hidden="true">
              · <ElapsedTime startedAt={processingSince} className="font-semibold" />
            </span>
          </span>
        ) : failed ? (
          <>
            <span className={cn(STATUS, "bg-[#2a1420] text-[#ffb3c4]")}>
              <CircleAlert size={13} aria-hidden="true" />
              <span>Failed</span>
            </span>
            <span className={cn(STATUS_NOTE, "line-clamp-2")} title={job.message}>
              {job.message}
            </span>
          </>
        ) : ready ? (
          <>
            <span className={cn(STATUS, "bg-[#1a302d] text-[#9de2c8]")}>
              <Check size={13} aria-hidden="true" />
              <span>Ready</span>
            </span>
            {job?.status === "done" && (
              <span className={cn(STATUS_NOTE, "tabular-nums")}>
                Processed in {formatDuration(job.startedAt, job.finishedAt)}
              </span>
            )}
          </>
        ) : (
          <span className={cn(STATUS, "bg-[#262033] text-[#cfc8e0]")}>
            <CircleDashed size={13} aria-hidden="true" />
            <span>Not processed</span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 justify-self-end" role="cell">
        {processing ? (
          <span className={cn(rowButton, "pointer-events-none opacity-60")} aria-disabled="true">
            <span>Building guide…</span>
          </span>
        ) : failed ? (
          <button
            type="button"
            className={cn(rowButton, "cursor-pointer")}
            onClick={() => startProcessing(document.document_id, job)}
          >
            <RotateCw size={14} aria-hidden="true" />
            <span>Try again</span>
          </button>
        ) : ready ? (
          <Link
            to="/documents/$documentId"
            params={{ documentId: document.document_id }}
            className={rowButton}
          >
            <span>Open guide</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        ) : (
          // The upload dialog finds the problems; uploading the same file again reuses this deck.
          <UploadPdfButton className={rowButton}>
            <span>Upload again</span>
            <ArrowRight size={14} aria-hidden="true" />
          </UploadPdfButton>
        )}
        <DeleteGuideButton
          documentId={document.document_id}
          title={documentTitle(document.filename)}
          disabled={processing}
          onDeleted={onDeleted}
        />
      </div>
    </div>
  );
}

function LibraryMessage({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div
      className="flex min-h-[88px] flex-wrap items-center gap-[13px] rounded-xl border border-db-border bg-db-surface px-[18px] py-4 min-[900px]:min-h-[120px] min-[900px]:gap-4 min-[900px]:px-6"
      role="status"
    >
      <span className={cn(iconTile, "size-[38px] rounded-lg min-[900px]:size-11")}>
        <FolderOpen size={19} aria-hidden="true" />
      </span>
      <div className="flex flex-[1_1_220px] flex-col gap-1 text-[13px] text-db-muted min-[900px]:text-[14px]">
        <p className="text-[14px] font-semibold text-db-text min-[900px]:text-[16px]">{title}</p>
        <p>{detail}</p>
      </div>
      {action && <div className="ml-auto flex-none">{action}</div>}
    </div>
  );
}

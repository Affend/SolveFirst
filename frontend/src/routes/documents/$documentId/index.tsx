import { useEffect, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CircleAlert, Download, FileText, History, Info, LoaderCircle, RotateCw, Sparkles } from "lucide-react";
import { cn } from "cn";
import { processDocument, toApiError } from "../../../api";
import { ElapsedTime } from "../../../components/ElapsedTime";
import { UploadPdfButton } from "../../../components/UploadDialog";
import { WorkspaceLayout } from "../../../components/WorkspaceLayout";
import { monoLabel, notice, secondaryButton, sectionHeading, textLink } from "../../../components/workspace-ui";
import { countAiDerived, formatDeletionTime, GUEST_RETENTION_DAYS, plural, problemPage } from "../../../format";
import { PROCESSING_POLL_MS, serverStartedAt } from "../../../processingJobs";
import type { Problem, ProblemsResult } from "../../../types";
import { useAuth } from "../../../useAuth";
import { documentTitle } from "../../../useMyDocuments";
import { useProblems } from "../../../useProblems";
import { findSampleCard, samplePdfUrl } from "../../../useSampleDecks";

// "Find problems again": idle, running (with a timer), or failed with a message.
type RerunState =
  | { status: "idle" }
  | { status: "running"; startedAt: number }
  | { status: "error"; message: string };

/** "01", "02": the numbers of the examples. */
const twoDigits = (n: number) => String(n).padStart(2, "0");

export const Route = createFileRoute("/documents/$documentId/")({ component: ProblemListPage });

function ProblemListPage() {
  const { documentId } = Route.useParams();
  const { state, retry } = useProblems(documentId);

  const data = state.status === "ready" ? state.data : null;
  const isSample = data?.is_sample ?? false;

  return (
    <WorkspaceLayout
      current={isSample ? "sample-decks" : "study-guides"}
      title={data ? documentTitle(data.filename) : "Study guide"}
      crumbs={[
        isSample
          ? { key: "list", node: <Link to="/sample-decks" className="hover:text-db-text">Sample decks</Link> }
          : { key: "list", node: <Link to="/study-guides" className="hover:text-db-text">My study guides</Link> },
      ]}
    >
      {isSample ? (
        <Link to="/sample-decks" className={cn(textLink, "self-start")}>
          <ArrowLeft size={15} aria-hidden="true" />
          Back to Sample decks
        </Link>
      ) : (
        <Link to="/study-guides" className={cn(textLink, "self-start")}>
          <ArrowLeft size={15} aria-hidden="true" />
          Back to My study guides
        </Link>
      )}

      {state.status === "loading" && (
        <p className="text-[14px] text-db-muted" role="status">
          Loading the problems…
        </p>
      )}
      {state.status === "error" &&
        (state.error.status === 409 ? (
          <PageMessage
            title="This deck isn't processed yet"
            detail="SolveFirst hasn't looked for problems in this deck. Upload it again to find them."
          >
            <UploadPdfButton className={secondaryButton}>Upload again</UploadPdfButton>
          </PageMessage>
        ) : state.error.status === 404 || state.error.status === 422 ? (
          <PageMessage title="We couldn't find this slide deck" detail="It may have been removed, or the link is wrong.">
            <Link to="/study-guides" className={secondaryButton}>
              Open My study guides
            </Link>
          </PageMessage>
        ) : (
          <PageMessage title="The problems did not load" detail={state.error.message}>
            <button type="button" className={cn(secondaryButton, "cursor-pointer")} onClick={retry}>
              Try again
            </button>
          </PageMessage>
        ))}
      {data && <ProblemList documentId={documentId} data={data} onReload={retry} />}
    </WorkspaceLayout>
  );
}

function ProblemList({ documentId, data, onReload }: { documentId: string; data: ProblemsResult; onReload: () => void }) {
  const [rerun, setRerun] = useState<RerunState>({ status: "idle" });
  const signedIn = useAuth().user !== null;
  const slideProblems = data.problems.filter((problem) => !problem.ai_generated);
  const aiExamples = data.problems.filter((problem) => problem.ai_generated);
  // A run started in another tab, or before a reload, comes from the backend. Its saved start time
  // is the same in every tab, so it wins over the time of this tab's own click.
  const serverStart = serverStartedAt(data.processing_started_at);
  const runningSince = serverStart ?? (rerun.status === "running" ? rerun.startedAt : null);
  const sampleCard = data.is_sample ? findSampleCard(data.filename) : undefined;

  // While a run goes on, load again every few seconds: to see when a run of another tab ends, and
  // to get the saved start time of this tab's own run. The current problems stay on screen.
  const polls = runningSince !== null;
  useEffect(() => {
    if (!polls) return;
    const timer = setTimeout(onReload, PROCESSING_POLL_MS);
    return () => clearTimeout(timer);
  }, [polls, data, onReload]);

  /** Find the problems again with the default model. The old result stays if it fails. */
  async function findProblemsAgain() {
    const confirmed = window.confirm(
      "Find the problems in this deck again?\n\n" +
        "This replaces the current results, uses your AI quota, and can take 1–3 minutes.",
    );
    if (!confirmed) return;
    setRerun({ status: "running", startedAt: Date.now() });
    try {
      // Keep the choice made at upload: with AI practice examples or without them.
      await processDocument(documentId, true, "default", data.ai_examples);
      setRerun({ status: "idle" });
      onReload(); // load the new results from the backend
    } catch (error) {
      setRerun({ status: "error", message: toApiError(error).message });
    }
  }

  return (
    <>
      <div className="flex flex-col gap-4 min-[720px]:flex-row min-[720px]:items-end min-[720px]:justify-between">
        <div className="flex min-w-0 flex-col gap-[7px]">
          <p className={monoLabel}>{data.is_sample ? "SAMPLE DECK" : "STUDY GUIDE"}</p>
          <h1 className="text-[30px] leading-[1.2] font-bold tracking-[-0.036em] [word-break:break-word] min-[900px]:text-[36px]">
            {documentTitle(data.filename)}
          </h1>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-db-muted">
            <span className="inline-flex min-w-0 items-center gap-2">
              <FileText size={15} aria-hidden="true" className="flex-none text-db-accent" />
              <span className="truncate">{data.filename}</span>
            </span>
            {data.model_name && <span>Found with {data.model_name}</span>}
          </p>
        </div>
        {/* Samples are fixed demo results, so they can't be run again. Their slides can be downloaded. */}
        {sampleCard && (
          <a
            className={cn(secondaryButton, "self-start min-[720px]:self-auto")}
            href={samplePdfUrl(sampleCard)}
            download
          >
            <Download size={14} aria-hidden="true" />
            Download the slides
          </a>
        )}
        {!data.is_sample && (
          <button
            type="button"
            className={cn(secondaryButton, "cursor-pointer self-start disabled:pointer-events-none disabled:opacity-60 min-[720px]:self-auto")}
            onClick={findProblemsAgain}
            disabled={runningSince !== null}
          >
            <RotateCw size={14} aria-hidden="true" />
            Find problems again
          </button>
        )}
      </div>

      {data.expires_at && (
        <p className={notice} role="note">
          <History size={16} aria-hidden="true" className="mt-0.5 flex-none text-db-warn" />
          <span>
            <strong className="font-semibold text-db-text">
              This guest upload is deleted on <time dateTime={data.expires_at}>{formatDeletionTime(data.expires_at)}</time>.
            </strong>{" "}
            SolveFirst keeps guest uploads for {GUEST_RETENTION_DAYS} days, then deletes the PDF and this study guide.{" "}
            {signedIn ? (
              "Upload the PDF again to keep it in My study guides."
            ) : (
              <>
                <Link to="/login" className="font-semibold text-db-accent underline-offset-2 hover:text-db-text hover:underline">
                  Sign in
                </Link>{" "}
                and upload the PDF again to keep it.
              </>
            )}
          </span>
        </p>
      )}

      {runningSince !== null && (
        <p className={notice} role="status">
          <LoaderCircle size={16} aria-hidden="true" className="mt-0.5 flex-none animate-spin text-db-accent motion-reduce:animate-none" />
          <span>
            Finding the problems again. This usually takes 1–3 minutes, and the current results stay until the new
            ones are ready. Time so far: <ElapsedTime startedAt={runningSince} className="font-semibold tabular-nums" />
          </span>
        </p>
      )}
      {rerun.status === "error" && runningSince === null && (
        <p className={notice} role="alert">
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 flex-none text-[#ffb3c4]" />
          <span>{rerun.message}</span>
        </p>
      )}

      {data.problems.length === 0 ? (
        <p className={notice} role="note">
          <Info size={16} aria-hidden="true" className="mt-0.5 flex-none text-db-accent" />
          <span>{data.message}</span>
        </p>
      ) : (
        <>
          {slideProblems.length > 0 ? (
            <ProblemSection
              id="problems-heading"
              title="Example problems"
              detail={`${plural(slideProblems.length, "problem")} found. Choose a problem to see the worked solution and its slide references.`}
              documentId={documentId}
              problems={slideProblems}
            />
          ) : (
            <p className={notice} role="note">
              <Info size={16} aria-hidden="true" className="mt-0.5 flex-none text-db-accent" />
              <span>No example problems were found in these slides. The AI practice examples below are based on them.</span>
            </p>
          )}
          {aiExamples.length > 0 && (
            <ProblemSection
              id="ai-examples-heading"
              title="AI practice examples"
              detail={`${plural(aiExamples.length, "example")} written by AI, each based on the slide it links to. They aren't in the slides, so check them against your notes.`}
              documentId={documentId}
              problems={aiExamples}
            />
          )}
        </>
      )}
    </>
  );
}

interface ProblemSectionProps {
  id: string; // the heading's id
  title: string;
  detail: string;
  documentId: string;
  problems: Problem[];
}

/** A heading, a short line under it, and the problems as a list of cards. */
function ProblemSection({ id, title, detail, documentId, problems }: ProblemSectionProps) {
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby={id}>
      <div className={sectionHeading}>
        <h2 id={id} className="text-[22px] leading-[1.3] font-bold tracking-[-0.017em]">
          {title}
        </h2>
        <p className="text-[13px] text-db-muted">{detail}</p>
      </div>
      <ol className="flex flex-col gap-2.5">
        {problems.map((problem) => (
          <ProblemRow key={problem.id} documentId={documentId} problem={problem} />
        ))}
      </ol>
    </section>
  );
}

/** One example problem. The whole card opens its worked solution. */
function ProblemRow({ documentId, problem }: { documentId: string; problem: Problem }) {
  const page = problemPage(problem);
  const aiCount = countAiDerived(problem);
  return (
    <li>
      <Link
        to="/documents/$documentId/problems/$problemId"
        params={{ documentId, problemId: String(problem.id) }}
        className="group/problem flex items-center gap-3.5 rounded-[11px] border border-db-border bg-db-surface p-4 transition-[border-color] duration-150 ease-[ease] hover:border-db-line motion-reduce:transition-none"
      >
        <span className="grid size-[38px] flex-none place-items-center rounded-lg bg-db-tile" aria-hidden="true">
          {problem.ai_generated ? (
            <Sparkles size={17} className="text-db-accent" />
          ) : (
            <span className={monoLabel}>{twoDigits(problem.position)}</span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
          <span className="text-[16px] leading-[1.3] font-[650] [word-break:break-word]">{problem.title}</span>
          <span className="text-[12px] leading-[1.3] text-db-muted">
            {page !== null && (problem.ai_generated ? `Based on page ${page} · ` : `Page ${page} · `)}
            {plural(problem.steps.length, "step")}
            {aiCount > 0 && !problem.ai_generated && (
              <>
                {" · "}
                <span className="font-medium text-db-warn">{aiCount} AI-derived</span>
              </>
            )}
          </span>
        </span>
        <span className="inline-flex flex-none items-center gap-2 rounded-lg bg-db-primary text-[13px] font-semibold text-db-text group-hover/problem:bg-db-primary-hover max-[719px]:size-[34px] max-[719px]:justify-center min-[720px]:px-3 min-[720px]:py-[9px]">
          <span className="max-[719px]:sr-only">View solution</span>
          <ArrowRight
            size={15}
            aria-hidden="true"
            className="transition-transform duration-150 ease-[ease] group-hover/problem:translate-x-0.5 motion-reduce:transition-none"
          />
        </span>
      </Link>
    </li>
  );
}

/** A message in place of the list: it did not load, or the deck is missing or not processed. */
function PageMessage({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[11px] border border-db-border bg-db-surface p-[18px]" role="alert">
      <h1 className="text-[18px] font-bold">{title}</h1>
      <p className="text-[13px] leading-normal text-db-muted">{detail}</p>
      {children}
    </div>
  );
}

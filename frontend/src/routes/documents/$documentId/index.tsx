import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { processDocument, toApiError } from "../../../api";
import { buttonClass } from "../../../components/buttonStyles";
import { ErrorBox } from "../../../components/ErrorBox";
import { Layout } from "../../../components/Layout";
import { SampleBadge } from "../../../components/SampleBadge";
import { ElapsedTime, Spinner, StatusCard } from "../../../components/StatusCard";
import { countAiDerived, plural, problemPage } from "../../../format";
import { useProblems } from "../../../useProblems";

// "Find problems again": idle, running (with a timer), or failed with a message.
type RerunState =
  | { status: "idle" }
  | { status: "running"; startedAt: number }
  | { status: "error"; message: string };

export const Route = createFileRoute("/documents/$documentId/")({ component: ProblemListPage });

function ProblemListPage() {
  const { documentId } = Route.useParams();
  const { state, retry } = useProblems(documentId);
  const [rerun, setRerun] = useState<RerunState>({ status: "idle" });

  /** Ask Gemini again (e.g. after switching to a stronger model). The old result stays if it fails. */
  async function findProblemsAgain() {
    const confirmed = window.confirm(
      "Find the problems in this deck again?\n\n" +
        "This replaces the current results, uses your Gemini quota, and can take 1–3 minutes.",
    );
    if (!confirmed) return;
    setRerun({ status: "running", startedAt: Date.now() });
    try {
      await processDocument(documentId, true);
      setRerun({ status: "idle" });
      retry(); // load the new results from the backend
    } catch (error) {
      setRerun({ status: "error", message: toApiError(error).message });
    }
  }

  if (state.status === "loading") {
    return (
      <Layout>
        <div className="mx-auto flex max-w-[780px] items-center gap-3" role="status">
          <Spinner />
          <p>Loading problems…</p>
        </div>
      </Layout>
    );
  }

  if (state.status === "error") {
    const { status, message } = state.error;
    return (
      <Layout>
        <div className="mx-auto max-w-[780px]">
          {status === 409 ? (
            <div className="app-notice">
              <p className="mb-3">This deck hasn't been processed yet. Upload it again to find its problems.</p>
              <Link to="/upload" className="app-link">
                Go to upload
              </Link>
            </div>
          ) : status === 404 || status === 422 ? (
            <div className="app-notice">
              <p className="mb-3">We couldn't find this slide deck.</p>
              <Link to="/upload" className="app-link">
                Upload a deck
              </Link>
            </div>
          ) : (
            <ErrorBox message={message} onRetry={retry} />
          )}
        </div>
      </Layout>
    );
  }

  const { data } = state;
  return (
    <Layout>
      <div className="mx-auto max-w-[780px]">
        <p className="app-eyebrow">Slide deck</p>
        <h1 className="app-h1 mb-3 [word-break:break-word]">{data.filename}</h1>

        <div className="mb-4 flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[0.9rem]">
          {data.is_sample && <SampleBadge />}
          {data.model_name && <span className="text-app-muted">Found with {data.model_name}</span>}
          {/* Samples are fixed demo results, so they can't be run again. */}
          {!data.is_sample && rerun.status !== "running" && (
            <button type="button" className={buttonClass({ small: true })} onClick={findProblemsAgain}>
              Find problems again
            </button>
          )}
        </div>

        {rerun.status === "running" && (
          <StatusCard title="Finding the problems again…" className="mb-4">
            This usually takes 1–3 minutes. The current results stay until the new ones are ready.
            Time so far: <ElapsedTime startedAt={rerun.startedAt} />
          </StatusCard>
        )}
        {rerun.status === "error" && <ErrorBox message={rerun.message} className="mb-4" />}

        {data.problems.length === 0 ? (
          <div className="app-notice">
            <p className="mb-3">{data.message}</p>
            <Link to="/upload" className="app-link">
              Upload another deck
            </Link>
          </div>
        ) : (
          <>
            <p className="mb-3 text-app-muted">
              Found {plural(data.problems.length, "example problem")} in this deck. Open one to see
              its solution step by step.
            </p>
            <ol className="mt-6 grid gap-3">
              {data.problems.map((problem) => {
                const page = problemPage(problem);
                const aiCount = countAiDerived(problem);
                return (
                  <li key={problem.id}>
                    <Link
                      className="app-link-card"
                      to="/documents/$documentId/problems/$problemId"
                      params={{ documentId, problemId: String(problem.id) }}
                    >
                      <span className="app-eyebrow">Problem {problem.position}</span>
                      <span className="mb-2 block text-[1.15rem] font-bold">{problem.title}</span>
                      <span className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-[0.9rem] text-app-muted">
                        {page !== null && <span className="font-bold text-app-link">Page {page}</span>}
                        <span>{plural(problem.steps.length, "step")}</span>
                        {aiCount > 0 && <span className="font-bold text-app-ai">{aiCount} AI-derived</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </Layout>
  );
}

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { getSamples, processDocument, toApiError, uploadDocument } from "../api";
import { buttonClass } from "../components/buttonStyles";
import { ErrorBox } from "../components/ErrorBox";
import { Layout } from "../components/Layout";
import { SampleBadge } from "../components/SampleBadge";
import { ElapsedTime, StatusCard } from "../components/StatusCard";
import { plural } from "../format";
import type { SampleDeck } from "../types";

// The screen goes through these stages: idle -> uploading -> processing -> done (or error).
type Stage =
  | { name: "idle" }
  | { name: "uploading"; fileName: string }
  | { name: "processing"; fileName: string; startedAt: number }
  | { name: "done"; documentId: string; fileName: string; problemCount: number; warning: string | null }
  // documentId is set when the upload worked but processing failed, so "Try again" skips the upload.
  | { name: "error"; message: string; documentId: string | null };

// A centered panel under the heading: progress, result or error.
const HERO_PANEL = "mx-auto w-[min(100%,560px)] text-left";

export const Route = createFileRoute("/upload")({ component: UploadPage });

function UploadPage() {
  const [stage, setStage] = useState<Stage>({ name: "idle" });
  const [file, setFile] = useState<File | null>(null); // the last chosen PDF, kept for "Try again"
  const [isDragging, setIsDragging] = useState(false);
  const [samples, setSamples] = useState<SampleDeck[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const isBusy = stage.name === "uploading" || stage.name === "processing";

  // Load the demo samples once. If the server can't be reached, the section simply stays hidden.
  useEffect(() => {
    getSamples()
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);

  /** Upload the PDF (unless it is already uploaded), then ask the backend to find its problems. */
  async function findProblems(pdf: File, alreadyUploadedId: string | null) {
    let documentId = alreadyUploadedId;
    let warning: string | null = null;
    try {
      if (documentId === null) {
        setStage({ name: "uploading", fileName: pdf.name });
        const upload = await uploadDocument(pdf);
        documentId = upload.document_id;
        warning = upload.warning;
      }
      setStage({ name: "processing", fileName: pdf.name, startedAt: Date.now() });
      const result = await processDocument(documentId);
      setStage({
        name: "done",
        documentId,
        fileName: pdf.name,
        problemCount: result.problems.length,
        warning,
      });
    } catch (error) {
      setStage({ name: "error", message: toApiError(error).message, documentId });
    }
  }

  /** A file was picked or dropped: check that it is a PDF, then start right away. */
  function start(chosen: File | undefined) {
    if (!chosen || isBusy) return;
    if (!chosen.name.toLowerCase().endsWith(".pdf")) {
      setFile(null);
      setStage({ name: "error", message: "Please choose a PDF file.", documentId: null });
      return;
    }
    setFile(chosen);
    void findProblems(chosen, null);
  }

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    start(event.target.files?.[0]);
    event.target.value = ""; // so the same file can be chosen again later
  }

  function onDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault(); // allows dropping
    if (!isBusy) setIsDragging(true);
  }

  function onDragLeave(event: DragEvent<HTMLElement>) {
    // Moving between elements inside the drop zone also fires this; only react when really leaving.
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault(); // stop the browser from opening the PDF itself
    setIsDragging(false);
    start(event.dataTransfer.files[0]);
  }

  const chooseFile = () => fileInput.current?.click();

  return (
    <Layout>
      <section
        className={cn(
          "relative rounded-[28px] border-2 border-dashed px-3 pt-10 pb-8 text-center transition-[border-color,background-color] duration-150 min-[720px]:px-6 min-[720px]:pt-16 min-[720px]:pb-12",
          isDragging ? "border-app-accent bg-[rgb(79_124_255/0.08)]" : "border-transparent",
        )}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <h1 className="mb-4 text-[clamp(2.1rem,7vw,3.6rem)] leading-[1.2] font-extrabold tracking-[-0.03em]">
          Learn from your slides,{" "}
          {/* nowrap: keep "step by step" on one line */}
          <span className="bg-brand-gradient bg-clip-text whitespace-nowrap text-transparent">step by step</span>
        </h1>
        <p className="mx-auto mb-9 max-w-[640px] text-[clamp(1.05rem,2.6vw,1.3rem)] text-app-muted">
          Upload your lecturer's slide deck. SolveFirst finds the example problems already in it and
          explains each one, with every step linked to its slide.
        </p>

        <input
          ref={fileInput}
          type="file"
          accept=".pdf,application/pdf"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFileChosen}
        />

        {stage.name === "idle" && (
          <>
            <button
              type="button"
              className="w-[min(100%,420px)] cursor-pointer rounded-[18px] border-0 bg-brand-gradient px-8 py-[22px] text-[1.35rem] font-bold text-white shadow-glow transition-[translate,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-glow-lg"
              onClick={chooseFile}
            >
              Select PDF file
            </button>
            <p className="mt-3.5 text-app-muted">or drop PDF here</p>
          </>
        )}

        {stage.name === "uploading" && (
          <div className={HERO_PANEL}>
            <StatusCard title={`Uploading ${stage.fileName}…`} />
          </div>
        )}

        {stage.name === "processing" && (
          <div className={HERO_PANEL}>
            <StatusCard title="Finding example problems in your slides…">
              This usually takes 1–3 minutes. Please keep this page open. Time so far:{" "}
              <ElapsedTime startedAt={stage.startedAt} />
            </StatusCard>
          </div>
        )}

        {stage.name === "done" && (
          <div
            className={cn(HERO_PANEL, "rounded-card border border-app-success-border bg-app-success-soft p-[18px]")}
            role="status"
          >
            <p className="mb-3">
              <strong className="text-app-success">
                {stage.problemCount > 0
                  ? `Done! Found ${plural(stage.problemCount, "example problem")}.`
                  : "Done. No example problems were found in this deck."}
              </strong>
            </p>
            <p className="mb-3 text-app-muted">{stage.fileName}</p>
            {stage.warning && <p className="mb-3 text-app-muted">{stage.warning}</p>}
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                className={buttonClass({ primary: true })}
                onClick={() => navigate({ to: "/documents/$documentId", params: { documentId: stage.documentId } })}
              >
                See the problems
              </button>
              <button type="button" className={buttonClass()} onClick={chooseFile}>
                Upload another deck
              </button>
            </div>
          </div>
        )}

        {stage.name === "error" && (
          <div className={HERO_PANEL}>
            <ErrorBox
              message={stage.message}
              onRetry={file ? () => void findProblems(file, stage.documentId) : undefined}
            />
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" className={buttonClass()} onClick={chooseFile}>
                Choose another file
              </button>
            </div>
          </div>
        )}

        {isDragging && <p className="mt-4 font-bold text-app-link">Drop your PDF to start</p>}
      </section>

      {samples.length > 0 && (
        <section className="mt-8" aria-labelledby="samples-title">
          <h2 id="samples-title" className="mb-3 text-[1.1rem] leading-[1.2] font-bold">No PDF at hand? Try a sample</h2>
          <p className="mb-3 text-app-muted">
            These decks were processed earlier. Their results are stored, so they open instantly,
            without calling the AI.
          </p>
          <ul className="mt-4 grid gap-3 min-[720px]:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
            {samples.map((sample) => (
              <li key={sample.document_id}>
                <Link
                  className="app-link-card"
                  to="/documents/$documentId"
                  params={{ documentId: sample.document_id }}
                >
                  <span className="mb-2 block text-[1.15rem] font-bold">{sample.filename}</span>
                  <span className="mb-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[0.9rem] text-app-muted">
                    <span>{plural(sample.problem_count, "example problem")}</span>
                    <span>{plural(sample.page_count, "page")}</span>
                  </span>
                  <SampleBadge />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ol className="mt-6 grid gap-3 min-[720px]:mt-10 min-[720px]:grid-cols-[repeat(3,1fr)]" aria-label="How SolveFirst works">
        <li className="app-card px-5 py-[18px]">
          <span className="app-number inline-grid">1</span>
          <h3 className="mt-2.5 mb-1 text-[1.05rem] font-bold">Upload your slides</h3>
          <p className="text-[0.95rem] text-app-muted">Any lecture deck saved as a PDF.</p>
        </li>
        <li className="app-card px-5 py-[18px]">
          <span className="app-number inline-grid">2</span>
          <h3 className="mt-2.5 mb-1 text-[1.05rem] font-bold">We find the examples</h3>
          <p className="text-[0.95rem] text-app-muted">Only problems already in the slides. Nothing is invented.</p>
        </li>
        <li className="app-card px-5 py-[18px]">
          <span className="app-number inline-grid">3</span>
          <h3 className="mt-2.5 mb-1 text-[1.05rem] font-bold">Learn step by step</h3>
          <p className="text-[0.95rem] text-app-muted">Every step links to its slide. AI-filled steps are clearly labeled.</p>
        </li>
      </ol>
    </Layout>
  );
}

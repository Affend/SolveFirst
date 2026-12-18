import { useId, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Circle,
  CircleDot,
  FileText,
  FileUp,
  FolderOpen,
  History,
  Info,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Dialog, Switch } from "radix-ui";
import { cn } from "cn";
import { DEFAULT_MODEL, processDocument, toApiError, uploadDocument, type ProcessingModel } from "../api";
import type { ModelOption } from "../types";
import { useModels } from "../useModels";
import { startProcessing } from "../processingJobs";
import { GUEST_RETENTION_DAYS } from "../format";
import { getAccessToken } from "../supabase";
import { useAuth } from "../useAuth";
import { ElapsedTime } from "./ElapsedTime";
import { primaryButton, textLink } from "./workspace-ui";
import { acceptAttribute, fileExtension, formatList, useUploadLimits } from "../useUploadLimits";

// The dialog goes through these steps: file -> model -> working -> (the guide opens) or error.
type Step =
  | { name: "file"; message: string | null } // message: why the last file was refused
  | { name: "model"; file: File }
  | { name: "working"; file: File; uploading: boolean; startedAt: number }
  // documentId is set when the upload worked but processing failed, so "Try again" skips the upload.
  | { name: "error"; file: File; message: string; documentId: string | null };

const dialogTitle = "text-[23px] leading-[1.25] font-bold tracking-[-0.022em] text-db-text";
const dialogText = "text-[14px] leading-[1.5] text-db-muted";
const dialogButton =
  "inline-flex cursor-pointer items-center gap-2 rounded-lg bg-db-primary px-3.5 py-[11px] text-[13px] font-[650] text-db-text hover:bg-db-primary-hover";
const quietNote = "flex items-center gap-2 text-[12px] leading-[1.45] text-db-muted [&>svg]:flex-none";

interface UploadPdfButtonProps {
  className?: string; // the button's look; the default is the purple "Upload slides" button
  children?: ReactNode; // the button's content; the default is an icon and "Upload slides"
}

/** A button that opens the dialog that uploads and processes a deck: "Upload slides", "Upload again". */
export function UploadPdfButton({ className = primaryButton, children }: UploadPdfButtonProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>({ name: "file", message: null });
  const isBusy = step.name === "working";

  function onOpenChange(next: boolean) {
    if (isBusy) return; // the backend is working: closing would lose the result
    setOpen(next);
    if (!next) setStep({ name: "file", message: null });
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger className={cn(className, "cursor-pointer")}>
        {children ?? (
          <>
            <Upload size={16} aria-hidden="true" />
            <span>Upload slides</span>
          </>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#08060fc4] data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none" />
        <Dialog.Content
          data-workspace
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] -translate-1/2 flex-col gap-4 overflow-y-auto rounded-[15px] border border-[#493a60] bg-db-surface p-5 font-inter text-db-text shadow-[0_24px_64px_rgb(0_0_0/0.45)] min-[480px]:p-6",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none",
            step.name === "file" ? "max-w-[496px]" : "max-w-[520px]",
          )}
          onEscapeKeyDown={(event) => isBusy && event.preventDefault()}
          onInteractOutside={(event) => isBusy && event.preventDefault()}
        >
          <UploadSteps
            step={step}
            setStep={setStep}
            onDone={() => {
              setOpen(false);
              setStep({ name: "file", message: null }); // ready for the next upload
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface StepsProps {
  step: Step;
  setStep: (step: Step) => void;
  onDone: () => void;
}

function UploadSteps({ step, setStep, onDone }: StepsProps) {
  const models = useModels(); // starts to load when the dialog opens, so it is ready at the model step
  const [pickedModel, setModel] = useState<ProcessingModel>(DEFAULT_MODEL);
  // A list that loaded again can lack the picked model: the default model is always there.
  const model = models.some((option) => option.id === pickedModel) ? pickedModel : DEFAULT_MODEL;
  const [aiExamples, setAiExamples] = useState(false); // also write AI practice examples
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const isGuest = !loading && user === null; // guest uploads are deleted after GUEST_RETENTION_DAYS

  /**
   * Upload the PDF (unless it is already uploaded), then find its problems. A signed-in user goes
   * to the study guide table at once and watches the processing there. A guest has no table, so
   * the dialog waits and then opens the guide.
   */
  async function processPdf(file: File, alreadyUploadedId: string | null) {
    let documentId = alreadyUploadedId;
    try {
      if (documentId === null) {
        setStep({ name: "working", file, uploading: true, startedAt: Date.now() });
        documentId = (await uploadDocument(file)).document_id;
      }
      // Ask Supabase now: the dialog may have opened before the stored session was read.
      if (await getAccessToken()) {
        startProcessing(documentId, { model, aiExamples });
        onDone();
        void navigate({ to: "/study-guides" });
        return;
      }
      setStep({ name: "working", file, uploading: false, startedAt: Date.now() });
      await processDocument(documentId, false, model, aiExamples);
      onDone();
      void navigate({ to: "/documents/$documentId", params: { documentId } });
    } catch (error) {
      setStep({ name: "error", file, message: toApiError(error).message, documentId });
    }
  }

  switch (step.name) {
    case "file":
      return (
        <FileStep
          message={step.message}
          isGuest={isGuest}
          onChosen={(file) => setStep({ name: "model", file })}
          onRefused={(message) => setStep({ name: "file", message })}
        />
      );
    case "model":
      return (
        <ModelStep
          file={step.file}
          models={models}
          model={model}
          onModelChange={setModel}
          aiExamples={aiExamples}
          onAiExamplesChange={setAiExamples}
          onBack={() => setStep({ name: "file", message: null })}
          onProcess={() => void processPdf(step.file, null)}
        />
      );
    case "working":
      return <WorkingStep file={step.file} uploading={step.uploading} startedAt={step.startedAt} />;
    case "error":
      return (
        <ErrorStep
          message={step.message}
          onRetry={() => void processPdf(step.file, step.documentId)}
          onChooseAnother={() => setStep({ name: "file", message: null })}
        />
      );
  }
}

/** The title row: the title and, unless the backend is working, a close button. */
function DialogHeading({ children, closable = true }: { children: ReactNode; closable?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Dialog.Title className={dialogTitle}>{children}</Dialog.Title>
      {closable && (
        <Dialog.Close
          className="-m-1.5 grid size-8 flex-none cursor-pointer place-items-center rounded-md text-db-muted hover:bg-db-tile hover:text-db-text"
          aria-label="Close"
        >
          <X size={19} aria-hidden="true" />
        </Dialog.Close>
      )}
    </div>
  );
}

interface FileStepProps {
  message: string | null;
  isGuest: boolean; // show that the upload is deleted after GUEST_RETENTION_DAYS
  onChosen: (file: File) => void;
  onRefused: (message: string) => void;
}

function FileStep({ message, isGuest, onChosen, onRefused }: FileStepProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const limits = useUploadLimits();
  const pdfOnly = limits.formats.length === 1;
  const formats = formatList(limits.formats);

  function choose(file: File | undefined) {
    if (!file) return;
    if (!limits.formats.includes(fileExtension(file.name))) {
      onRefused(
        pdfOnly
          ? "This file isn't a PDF. Export your slides as a PDF, then choose it again."
          : `This file type isn't supported. Choose a ${formats} file.`,
      );
    } else if (file.size > limits.max_upload_mb * 1024 * 1024) {
      const size = (file.size / (1024 * 1024)).toFixed(1);
      onRefused(
        `This file is ${size} MB. The limit is ${limits.max_upload_mb} MB. Compress the images or split the deck, then choose it again.`,
      );
    } else {
      onChosen(file);
    }
  }

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    choose(event.target.files?.[0]);
    event.target.value = ""; // so the same file can be chosen again later
  }

  function onDragLeave(event: DragEvent<HTMLElement>) {
    // Moving between elements inside the drop zone also fires this; only react when really leaving.
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault(); // stop the browser from opening the file itself
    setIsDragging(false);
    choose(event.dataTransfer.files[0]);
  }

  return (
    <>
      <DialogHeading>{pdfOnly ? "Upload a lecture PDF" : "Upload lecture slides"}</DialogHeading>
      <Dialog.Description className={dialogText}>
        {pdfOnly
          ? "Choose a PDF exported from your lecture slides."
          : `Choose your lecture slides as a ${formats} file.`}{" "}
        SolveFirst will extract the examples already in the deck.
      </Dialog.Description>
      <div
        className={cn(
          "flex flex-col items-center gap-[9px] rounded-[10px] border border-dashed p-[18px] text-center transition-[border-color,background-color] duration-150 motion-reduce:transition-none",
          isDragging ? "border-db-accent bg-db-tile" : "border-[#7356a3] bg-[#211831]",
        )}
        onDragOver={(event) => {
          event.preventDefault(); // allows dropping
          setIsDragging(true);
        }}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <span className="grid size-[38px] place-items-center rounded-lg bg-db-tile text-db-accent">
          <FileUp size={19} aria-hidden="true" />
        </span>
        <p className="text-[14px] font-semibold">
          {isDragging ? "Drop the file to choose it" : "Drop your lecture slides here"}
        </p>
        <input
          ref={fileInput}
          type="file"
          accept={acceptAttribute(limits.formats)}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onFileChosen}
        />
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-db-primary px-3.5 py-2.5 text-[13px] font-semibold text-db-text hover:bg-db-primary-hover"
          onClick={() => fileInput.current?.click()}
        >
          <FolderOpen size={16} aria-hidden="true" />
          <span>Choose file</span>
        </button>
      </div>
      {message && (
        <p className="rounded-lg border border-[#6b2b3f] bg-[#2a1420] px-3 py-2.5 text-[13px] text-[#ffb3c4]" role="alert">
          {message}
        </p>
      )}
      {isGuest && <GuestRetentionNotice />}
      <UploadLimitList formats={formats} maxMb={limits.max_upload_mb} maxPages={limits.max_pages} pdfOnly={pdfOnly} />
    </>
  );
}

/** Tells a guest, before they choose a file, that SolveFirst deletes the upload after 7 days. */
function GuestRetentionNotice() {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-db-notice-line bg-db-notice px-3 py-2.5" role="note">
      <History size={16} aria-hidden="true" className="mt-0.5 flex-none text-db-warn" />
      <p className="text-[13px] leading-[1.5] text-db-body">
        <span className="font-semibold text-db-text">Guest uploads are kept for {GUEST_RETENTION_DAYS} days.</span>{" "}
        After that, SolveFirst deletes the PDF and its study guide.{" "}
        <Link to="/login" className="font-semibold text-db-accent underline-offset-2 hover:text-db-text hover:underline">
          Sign in
        </Link>{" "}
        to keep your study guides.
      </p>
    </div>
  );
}

/** The upload limits as three short facts, so a student knows them before choosing a file. */
function UploadLimitList({
  formats,
  maxMb,
  maxPages,
  pdfOnly,
}: {
  formats: string;
  maxMb: number;
  maxPages: number;
  pdfOnly: boolean;
}) {
  const items = [
    { term: "Formats", value: formats },
    { term: "Largest file", value: `${maxMb} MB` },
    { term: "Longest deck", value: `${maxPages} pages` },
  ];
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-1 gap-2 min-[440px]:grid-cols-3">
        {items.map((item) => (
          <div
            key={item.term}
            className="flex items-baseline justify-between gap-3 rounded-lg border border-[#38304a] px-3 py-2 min-[440px]:flex-col min-[440px]:justify-start min-[440px]:gap-0.5"
          >
            <dt className="text-[11px] text-db-muted">{item.term}</dt>
            <dd className="text-[13px] font-semibold">{item.value}</dd>
          </div>
        ))}
      </dl>
      {!pdfOnly && (
        <p className={quietNote}>
          <Info size={15} aria-hidden="true" />
          <span>SolveFirst converts PPTX and PPT files to PDF first. Each slide becomes one page.</span>
        </p>
      )}
    </div>
  );
}

interface ModelStepProps {
  file: File;
  models: ModelOption[];
  model: ProcessingModel;
  onModelChange: (model: ProcessingModel) => void;
  aiExamples: boolean;
  onAiExamplesChange: (aiExamples: boolean) => void;
  onBack: () => void;
  onProcess: () => void;
}

function ModelStep({
  file,
  models,
  model,
  onModelChange,
  aiExamples,
  onAiExamplesChange,
  onBack,
  onProcess,
}: ModelStepProps) {
  const groupName = useId();
  const switchId = useId();
  const switchDetailId = useId();
  const chosen = models.find((option) => option.id === model) ?? models[0];

  return (
    <>
      <DialogHeading>Choose a processing model</DialogHeading>
      <Dialog.Description className={dialogText}>
        Select the model that will turn your lecture PDF into a study guide.
      </Dialog.Description>
      <SelectedFile file={file} status="PDF selected" />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[13px] font-semibold">Processing model</legend>
        {models.map((option) => {
          const checked = option.id === chosen.id;
          const Icon = checked ? CircleDot : Circle;
          return (
            <label
              key={option.id}
              className={cn(
                "flex cursor-pointer items-center gap-[11px] rounded-lg border p-3 transition-[border-color,background-color] duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-db-accent motion-reduce:transition-none",
                checked ? "border-[#9c7af4] bg-db-tile" : "border-[#38304a] bg-db-surface hover:border-db-line-hover",
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={option.id}
                checked={checked}
                onChange={() => onModelChange(option.id)}
                className="sr-only"
              />
              <Icon
                size={18}
                aria-hidden="true"
                className={cn("flex-none", checked ? "text-db-accent" : "text-db-muted")}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[14px] font-semibold [overflow-wrap:anywhere]">{option.name}</span>
                <span className="text-[12px] leading-[1.45] text-db-muted">{option.detail}</span>
              </span>
              {option.is_default && (
                <span className="flex-none rounded-[5px] bg-[#42315e] px-[7px] py-1 text-[11px] font-semibold text-[#e2d5ff]">
                  Default
                </span>
              )}
            </label>
          );
        })}
      </fieldset>
      <div
        className={cn(
          "flex items-start gap-[11px] rounded-lg border p-3 transition-[border-color,background-color] duration-150 motion-reduce:transition-none",
          aiExamples ? "border-[#9c7af4] bg-db-tile" : "border-[#38304a] bg-db-surface",
        )}
      >
        <Sparkles
          size={18}
          aria-hidden="true"
          className={cn("mt-px flex-none", aiExamples ? "text-db-accent" : "text-db-muted")}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={switchId} className="cursor-pointer text-[14px] font-semibold">
            Add AI practice examples
          </label>
          <span id={switchDetailId} className="text-[12px] leading-[1.45] text-db-muted">
            The model also writes new examples, each based on a slide that teaches a concept or method. They are
            labeled AI-made and link to their slide.
          </span>
        </span>
        <Switch.Root
          id={switchId}
          checked={aiExamples}
          onCheckedChange={onAiExamplesChange}
          aria-describedby={switchDetailId}
          className="relative mt-px inline-flex h-[22px] w-[38px] flex-none cursor-pointer items-center rounded-full border border-[#4a3f60] bg-[#2a2238] p-0.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-db-accent data-[state=checked]:border-db-primary data-[state=checked]:bg-db-primary motion-reduce:transition-none"
        >
          <Switch.Thumb className="block size-4 rounded-full bg-[#cfc8e0] transition-transform duration-150 data-[state=checked]:translate-x-4 data-[state=checked]:bg-white motion-reduce:transition-none" />
        </Switch.Root>
      </div>
      {chosen.note && (
        <p className={quietNote}>
          <Info size={15} aria-hidden="true" />
          <span>{chosen.note}</span>
        </p>
      )}
      <div className="flex items-center justify-between gap-4 pt-0.5">
        <button type="button" className={cn(textLink, "cursor-pointer")} onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back</span>
        </button>
        <button
          type="button"
          className={dialogButton}
          onClick={onProcess}
        >
          <span>Process PDF</span>
          <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

/** The chosen file in one line: an icon, its name and a short status on the right. */
function SelectedFile({ file, status }: { file: File; status: string }) {
  return (
    <div className="flex items-center gap-[9px] rounded-lg border border-db-border bg-[#110e1c] px-3 py-2.5">
      <FileText size={16} aria-hidden="true" className="flex-none text-db-accent" />
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" title={file.name}>
        {file.name}
      </span>
      <span className="flex-none text-[11px] text-db-muted">{status}</span>
    </div>
  );
}

function WorkingStep({ file, uploading, startedAt }: { file: File; uploading: boolean; startedAt: number }) {
  return (
    <>
      <DialogHeading closable={false}>{uploading ? "Uploading your slides" : "Building your study guide"}</DialogHeading>
      <Dialog.Description className={dialogText}>
        {uploading
          ? fileExtension(file.name) === "pdf"
            ? "Sending the deck to SolveFirst."
            : "Sending the deck to SolveFirst and converting it to PDF. This can take up to a minute."
          : "SolveFirst is finding the example problems in your slides. This usually takes 1–3 minutes. Keep this page open."}
      </Dialog.Description>
      <SelectedFile file={file} status={uploading ? "Uploading" : "Processing"} />
      <div role="status" className="flex flex-col gap-2.5">
        {/* An endless progress bar: we cannot know how long Gemini will take. */}
        <div
          className="h-1.5 overflow-hidden rounded-full bg-db-tile after:block after:h-full after:w-[40%] after:animate-app-progress-slide after:rounded-[inherit] after:bg-db-primary motion-reduce:after:animate-none"
          aria-hidden="true"
        />
        {!uploading && (
          <p className="text-[12px] text-db-muted">
            Time so far: <ElapsedTime startedAt={startedAt} />
          </p>
        )}
      </div>
    </>
  );
}

interface ErrorStepProps {
  message: string;
  onRetry: () => void;
  onChooseAnother: () => void;
}

function ErrorStep({ message, onRetry, onChooseAnother }: ErrorStepProps) {
  return (
    <>
      <DialogHeading>The study guide wasn’t built</DialogHeading>
      <Dialog.Description className="rounded-lg border border-[#6b2b3f] bg-[#2a1420] px-3 py-2.5 text-[13px] leading-[1.5] text-[#ffb3c4]">
        {message}
      </Dialog.Description>
      <div className="flex flex-wrap items-center justify-between gap-4 pt-0.5">
        <button type="button" className={cn(textLink, "cursor-pointer")} onClick={onChooseAnother}>
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Choose another file</span>
        </button>
        <button
          type="button"
          className={dialogButton}
          onClick={onRetry}
        >
          Try again
        </button>
      </div>
    </>
  );
}

import { useEffect, useRef, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { LoaderCircle, RotateCw } from "lucide-react";
import { cn } from "cn";
import { serverStartedAt } from "../processingJobs";
import { prepareSample, useSampleJob } from "../sampleJobs";
import type { SampleDeck } from "../types";
import { findSampleDeck, type SampleCard } from "../useSampleDecks";
import { ElapsedTime } from "./ElapsedTime";

/** What a sample card shows: a link to the guide, or the state of its first preparation. */
export type SampleState =
  | { status: "ready" }
  | { status: "idle" }
  | { status: "preparing"; startedAt: number }
  | { status: "failed"; message: string };

interface SampleDeckLinkProps {
  card: SampleCard;
  samples: SampleDeck[];
  className: string;
  children: (state: SampleState) => ReactNode;
}

/**
 * Opens a sample deck. A stored result opens at once. A sample without one is prepared first:
 * the backend finds its problems (1–3 minutes, once), then the guide opens.
 */
export function SampleDeckLink({ card, samples, className, children }: SampleDeckLinkProps) {
  const navigate = useNavigate();
  const job = useSampleJob(card.file);
  const deck = findSampleDeck(card, samples);

  // Open the guide when the preparation ends, but only if the student is still on this page.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const documentId = job?.status === "done" ? job.documentId : deck?.ready ? deck.document_id : null;
  if (documentId) {
    return (
      <Link className={className} to="/documents/$documentId" params={{ documentId }}>
        {children({ status: "ready" })}
      </Link>
    );
  }

  // Another visitor (or the server's startup) may be preparing this sample already.
  const serverStart = serverStartedAt(deck?.processing_started_at ?? null);
  let state: SampleState = { status: "idle" };
  if (job?.status === "preparing") state = { status: "preparing", startedAt: job.startedAt };
  else if (job?.status === "failed") state = { status: "failed", message: job.message };
  else if (serverStart !== null) state = { status: "preparing", startedAt: serverStart };

  function open() {
    if (job?.status === "preparing") return;
    prepareSample(card.file, serverStart ?? Date.now()).then(
      (id) => {
        if (mounted.current) void navigate({ to: "/documents/$documentId", params: { documentId: id } });
      },
      () => {}, // the card shows the error from the job
    );
  }

  return (
    <button
      type="button"
      className={cn(className, "w-full cursor-pointer text-left")}
      onClick={open}
      aria-busy={state.status === "preparing"}
    >
      {children(state)}
    </button>
  );
}

interface SampleActionProps {
  state: SampleState;
  label: string; // e.g. "Open sample"
  icon: ReactNode; // the arrow after the label
}

/** The action line of a sample card: its label, a timer while it is prepared, or "Try again". */
export function SampleAction({ state, label, icon }: SampleActionProps) {
  if (state.status === "preparing") {
    return (
      <>
        <LoaderCircle size={14} aria-hidden="true" className="flex-none animate-spin motion-reduce:animate-none" />
        <span role="status">
          Preparing the guide <ElapsedTime startedAt={state.startedAt} className="tabular-nums" />
        </span>
      </>
    );
  }
  if (state.status === "failed") {
    return (
      <>
        <RotateCw size={14} aria-hidden="true" className="flex-none" />
        <span>Try again</span>
      </>
    );
  }
  return (
    <>
      <span>{label}</span>
      {icon}
    </>
  );
}

/** Why the last preparation failed, inside the card. Renders nothing otherwise. */
export function SampleError({ state, className }: { state: SampleState; className?: string }) {
  if (state.status !== "failed") return null;
  return (
    <span role="alert" className={cn("text-[12px] leading-snug text-[#ffb3c4]", className)}>
      {state.message}
    </span>
  );
}

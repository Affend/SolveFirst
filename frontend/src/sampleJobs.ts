// The sample decks being prepared in this browser tab. A sample that the backend has not processed
// yet takes 1–3 minutes to open the first time, so the request lives here, outside React: the
// student can leave the page, and the card shows the same timer when they come back.

import { useSyncExternalStore } from "react";
import { openSample, toApiError } from "./api";

export type SampleJob =
  | { status: "preparing"; startedAt: number; done: Promise<string> }
  | { status: "done"; documentId: string }
  | { status: "failed"; message: string };

let jobs: ReadonlyMap<string, SampleJob> = new Map(); // by sample file name
const listeners = new Set<() => void>();

function setJob(fileName: string, job: SampleJob) {
  const next = new Map(jobs);
  next.set(fileName, job);
  jobs = next;
  listeners.forEach((listener) => listener());
}

/**
 * Open a sample: the backend stores and processes it if needed. Resolves with the document id.
 * A second call while the first one runs returns the same request.
 */
export function prepareSample(fileName: string, startedAt = Date.now()): Promise<string> {
  const running = jobs.get(fileName);
  if (running?.status === "preparing") return running.done;
  const done = openSample(fileName).then(
    (result) => {
      setJob(fileName, { status: "done", documentId: result.document_id });
      return result.document_id;
    },
    (error: unknown) => {
      setJob(fileName, { status: "failed", message: toApiError(error).message });
      throw error;
    },
  );
  setJob(fileName, { status: "preparing", startedAt, done });
  return done;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The job of one sample in this tab, or undefined when none was started. */
export function useSampleJob(fileName: string): SampleJob | undefined {
  return useSyncExternalStore(subscribe, () => jobs.get(fileName));
}

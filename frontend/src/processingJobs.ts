// The decks being processed in this browser tab. A processing request takes 1–3 minutes, so it
// lives here, outside React: the student can leave the upload dialog and watch its progress in the
// study guide table. The backend also saves when a processing starts (processing_started_at), so
// other tabs and a reloaded page show the same timer. They ask the backend again every few seconds
// until the processing ends.

import { useSyncExternalStore } from "react";
import { processDocument, toApiError, type ProcessingModel } from "./api";

/** What the student chose in the upload dialog. "Try again" uses the same choices. */
export interface ProcessingChoices {
  model: ProcessingModel;
  aiExamples: boolean; // also write AI practice examples
}

export type ProcessingJob = ProcessingChoices &
  (
    | { status: "processing"; startedAt: number }
    | { status: "done"; startedAt: number; finishedAt: number }
    | { status: "failed"; startedAt: number; finishedAt: number; message: string }
  );

interface Snapshot {
  jobs: ReadonlyMap<string, ProcessingJob>; // by document id
  revision: number; // goes up when a job starts or ends, so lists know to load again
}

/** How often a page asks the backend again while a deck is being processed. */
export const PROCESSING_POLL_MS = 5000;

let snapshot: Snapshot = { jobs: new Map(), revision: 0 };
const listeners = new Set<() => void>();

// Tells the other tabs of this browser when a processing starts or ends, so their lists load again.
const otherTabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("solvefirst-processing");

function setSnapshot(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function setJob(documentId: string, job: ProcessingJob) {
  const jobs = new Map(snapshot.jobs);
  jobs.set(documentId, job);
  setSnapshot({ jobs, revision: snapshot.revision + 1 });
  otherTabs?.postMessage(documentId);
}

// Wait a moment before loading again: the other tab's processing request may not have reached the
// backend yet.
otherTabs?.addEventListener("message", () =>
  setTimeout(() => setSnapshot({ ...snapshot, revision: snapshot.revision + 1 }), 1000),
);

/** Find the problems of an uploaded deck in the background. Does nothing if it is already running. */
export function startProcessing(documentId: string, { model, aiExamples }: ProcessingChoices) {
  if (snapshot.jobs.get(documentId)?.status === "processing") return;
  const startedAt = Date.now();
  const choices = { model, aiExamples };
  setJob(documentId, { status: "processing", startedAt, ...choices });
  processDocument(documentId, false, model, aiExamples).then(
    () => setJob(documentId, { status: "done", startedAt, finishedAt: Date.now(), ...choices }),
    (error: unknown) =>
      setJob(documentId, {
        status: "failed",
        startedAt,
        finishedAt: Date.now(),
        ...choices,
        message: toApiError(error).message,
      }),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The processing jobs of this tab, and a number that changes when one starts or ends. */
export function useProcessingJobs(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot);
}

/** The backend's processing start as a time for <ElapsedTime>, or null when no processing runs. */
export function serverStartedAt(processingStartedAt: string | null): number | null {
  if (processingStartedAt === null) return null;
  const time = Date.parse(processingStartedAt);
  return Number.isNaN(time) ? null : time;
}

/** "1:42": minutes and seconds between two times. */
export function formatDuration(from: number, to: number): string {
  const seconds = Math.max(0, Math.floor((to - from) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

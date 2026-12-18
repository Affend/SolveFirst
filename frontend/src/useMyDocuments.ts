import { useEffect, useState } from "react";
import { ApiError, getMyDocuments, toApiError } from "./api";
import { PROCESSING_POLL_MS, useProcessingJobs } from "./processingJobs";
import type { MyDocument } from "./types";
import { useAuth } from "./useAuth";

export type MyDocumentsState =
  | { status: "loading" }
  | { status: "guest" } // only signed-in users have a list of their own uploads
  | { status: "error"; error: ApiError }
  | { status: "ready"; documents: MyDocument[] };

/**
 * The signed-in user's uploaded decks. Loads again when the user signs in or out, and when a deck
 * starts or ends processing in this tab or another tab (a new upload appears, a finished one
 * becomes ready). While the backend processes a deck, loads again every few seconds.
 */
export function useMyDocuments() {
  const { user, loading } = useAuth();
  const { jobs, revision } = useProcessingJobs();
  const [attempt, setAttempt] = useState(0); // bumping this number loads again ("Try again")
  const requestKey = user ? `${user.id}#${attempt}#${revision}` : null;
  // The last answer, labeled with the request it belongs to.
  const [answer, setAnswer] = useState<{ key: string; state: MyDocumentsState } | null>(null);

  useEffect(() => {
    if (requestKey === null) return;
    let cancelled = false; // ignore a late answer for a user who has signed out meanwhile
    getMyDocuments()
      .then((documents) => {
        if (!cancelled) setAnswer({ key: requestKey, state: { status: "ready", documents } });
      })
      .catch((error: unknown) => {
        if (!cancelled) setAnswer({ key: requestKey, state: { status: "error", error: toApiError(error) } });
      });
    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  // Each answer that still shows a deck in processing starts one timer for the next load. A deck
  // processed in this tab counts too: the next answer gives its start time as the backend saved it.
  const anyProcessing =
    answer?.state.status === "ready" &&
    answer.state.documents.some(
      (document) =>
        document.processing_started_at !== null || jobs.get(document.document_id)?.status === "processing",
    );
  useEffect(() => {
    if (!anyProcessing) return;
    const timer = setTimeout(() => setAttempt((n) => n + 1), PROCESSING_POLL_MS);
    return () => clearTimeout(timer);
  }, [anyProcessing, answer]);

  let state: MyDocumentsState;
  if (loading) state = { status: "loading" };
  else if (requestKey === null) state = { status: "guest" };
  else if (answer?.key === requestKey) state = answer.state;
  // Loading again for the same user: keep the last list on screen instead of a loading line.
  else if (answer?.state.status === "ready" && answer.key.split("#")[0] === user?.id) state = answer.state;
  else state = { status: "loading" };
  return { state, retry: () => setAttempt((n) => n + 1) };
}

/** A deck's title for lists: its file name without ".pdf", ".pptx" or ".ppt". */
export function documentTitle(filename: string): string {
  return filename.replace(/\.(pdf|pptx?)$/i, "");
}

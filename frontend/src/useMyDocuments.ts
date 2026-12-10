import { useEffect, useState } from "react";
import { ApiError, getMyDocuments, toApiError } from "./api";
import { useProcessingJobs } from "./processingJobs";
import type { MyDocument } from "./types";
import { useAuth } from "./useAuth";

export type MyDocumentsState =
  | { status: "loading" }
  | { status: "guest" } // only signed-in users have a list of their own uploads
  | { status: "error"; error: ApiError }
  | { status: "ready"; documents: MyDocument[] };

/**
 * The signed-in user's uploaded decks. Loads again when the user signs in or out, and when a deck
 * starts or ends processing in this tab (a new upload appears, a finished one becomes ready).
 */
export function useMyDocuments() {
  const { user, loading } = useAuth();
  const { revision } = useProcessingJobs();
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

  let state: MyDocumentsState;
  if (loading) state = { status: "loading" };
  else if (requestKey === null) state = { status: "guest" };
  else if (answer?.key === requestKey) state = answer.state;
  // Loading again for the same user: keep the last list on screen instead of a loading line.
  else if (answer?.state.status === "ready" && answer.key.split("#")[0] === user?.id) state = answer.state;
  else state = { status: "loading" };
  return { state, retry: () => setAttempt((n) => n + 1) };
}

/** A deck's title for lists: its file name without ".pdf". */
export function documentTitle(filename: string): string {
  return filename.replace(/\.pdf$/i, "");
}

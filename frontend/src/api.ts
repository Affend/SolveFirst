// Every call to the SolveFirst backend lives here. The frontend never talks to Gemini or TiDB.

import { getAccessToken } from "./supabase";
import type { ModelOption, MyDocument, ProblemsResult, SampleDeck, UploadLimits, UploadResult } from "./types";

// Where the FastAPI backend runs. To change it, put VITE_API_URL=... in frontend/.env.local
export const API_URL: string = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:8000";

/** An error whose message is clear enough to show to a student as it is. */
export class ApiError extends Error {
  status: number | null; // the HTTP status, or null when there was no answer from the server

  constructor(message: string, status: number | null) {
    super(message);
    this.status = status;
  }
}

/** Make sure any thrown value becomes an ApiError with a readable message. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError("Something went wrong. Please try again.", null);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  // A signed-in user's access token tells the backend who sent the request. Guests send none.
  const headers = new Headers(options.headers);
  const token = await getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    // fetch only throws when there is no answer at all: server stopped, wrong address, no network.
    throw new ApiError(
      "Can't reach the SolveFirst server. Make sure the backend is running, then try again.",
      null,
    );
  }
  if (!response.ok) {
    throw new ApiError(await readErrorMessage(response), response.status);
  }
  if (response.status === 204) return undefined as T; // "No Content": a delete has no body
  return (await response.json()) as T;
}

/** The backend answers errors with {"detail": "<plain English message>"}. Use it when present. */
async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // The answer was not JSON: use the general message below.
  }
  return `Something went wrong (error ${response.status}). Please try again.`;
}

export function uploadDocument(file: File): Promise<UploadResult> {
  const form = new FormData();
  form.append("file", file);
  return request<UploadResult>("/documents", { method: "POST", body: form });
}

// documentId below is the random public id from the web address, e.g. "x7Qk2bE9...".

/**
 * Which model processes a deck: an id from GET /models. "default" is the main Gemini model, which
 * falls back to the backup Gemini model when it is busy. Other ids are "lite" or "<provider>:<model>".
 */
export type ProcessingModel = string;

/** The model that every server offers. Used when the list of models can't be loaded. */
export const DEFAULT_MODEL: ProcessingModel = "default";

/** The models a student can choose to process a deck, the default first. */
export function getModels(): Promise<ModelOption[]> {
  return request<ModelOption[]>("/models");
}

/**
 * Find the problems with the chosen model. force=true runs it again even if the deck was already
 * processed. aiExamples=true also asks the model for new practice examples, each based on one
 * slide. A deck processed without them is then processed again.
 */
export function processDocument(
  documentId: string,
  force = false,
  model: ProcessingModel = "default",
  aiExamples = false,
): Promise<ProblemsResult> {
  const query = new URLSearchParams();
  if (force) query.set("force", "true");
  if (model !== DEFAULT_MODEL) query.set("model", model);
  if (aiExamples) query.set("ai_examples", "true");
  const search = query.size > 0 ? `?${query}` : "";
  return request<ProblemsResult>(`/documents/${encodeURIComponent(documentId)}/process${search}`, {
    method: "POST",
  });
}

export function getProblems(documentId: string): Promise<ProblemsResult> {
  return request<ProblemsResult>(`/documents/${encodeURIComponent(documentId)}/problems`);
}

/** The demo samples. A ready sample opens without an AI call. */
export function getSamples(): Promise<SampleDeck[]> {
  return request<SampleDeck[]>("/samples");
}

/**
 * Open a sample deck by its file name. If the backend has no result for it yet, it finds the
 * problems now (1–3 minutes, once). Later calls answer at once.
 */
export function openSample(fileName: string): Promise<ProblemsResult> {
  return request<ProblemsResult>(`/samples/${encodeURIComponent(fileName)}/open`, { method: "POST" });
}

/** The decks the signed-in user uploaded, newest first. A guest gets a 401 error. */
export function getMyDocuments(): Promise<MyDocument[]> {
  return request<MyDocument[]>("/me/documents");
}

/**
 * Remove a deck from the signed-in user's list. The backend deletes the deck and its PDF too,
 * unless another account also has it in its list.
 */
export function deleteMyDocument(documentId: string): Promise<void> {
  return request<void>(`/me/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" });
}

/** Address of one PDF page as a PNG image, ready for an <img src>. */
export function pageImageUrl(documentId: string, pageNumber: number): string {
  return `${API_URL}/documents/${encodeURIComponent(documentId)}/pages/${pageNumber}/image`;
}

/** The file formats and limits of an upload. The backend checks them again. */
export function getUploadLimits(): Promise<UploadLimits> {
  return request<UploadLimits>("/upload-limits");
}

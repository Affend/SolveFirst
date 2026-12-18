// TypeScript versions of the JSON the backend sends. They mirror app/schemas.py.

// document_id is a random public id (e.g. "x7Qk2bE9..."), used in web addresses.

export interface UploadResult {
  document_id: string;
  filename: string;
  page_count: number;
  pages_with_text: number;
  status: "uploaded" | "processed";
  already_uploaded: boolean;
  warning: string | null;
  expires_at: string | null; // ISO time (UTC) when a guest upload is deleted; null: it stays
}

// Math format: formula and work are LaTeX; text fields may contain inline math as $...$.
export interface Step {
  step_number: number;
  text: string;
  formula: string | null; // null for steps saved before worked calculations existed
  work: string[]; // one LaTeX line per item
  result: string | null;
  reason: string;
  page_number: number;
  source_quote: string;
  ai_derived: boolean; // Gemini: neither this step nor its result is shown in the slides
  quote_verified: boolean; // the quote was found in the page's text
}

export interface Problem {
  id: number;
  position: number;
  title: string;
  page_number: number | null; // page where the problem is stated
  given: string;
  asked: string;
  concept: string;
  steps: Step[];
  final_answer: string | null;
  ai_generated: boolean; // an AI practice example based on a slide, not an example from the slides
}

export interface ProblemsResult {
  document_id: string;
  filename: string;
  page_count: number;
  model_name: string | null; // the Gemini model that found these problems
  is_sample: boolean; // a stored demo sample: opens without an AI call, can't be re-processed
  cached: boolean;
  ai_examples: boolean; // made with "AI practice examples" turned on
  message: string;
  problems: Problem[];
  processing_started_at: string | null; // ISO time (UTC) while the deck is being processed again
  expires_at: string | null; // ISO time (UTC) when a guest upload is deleted; null: it stays
}

// One deck in the signed-in user's "My study guides" list.
export interface MyDocument {
  document_id: string;
  filename: string;
  page_count: number;
  status: "uploaded" | "processed"; // "processed": the problems were found, so the guide opens
  problem_count: number;
  added_at: string; // ISO date and time this user uploaded the deck
  processing_started_at: string | null; // ISO time (UTC) while the deck is being processed
}

// A sample deck from GET /samples. One that isn't ready opens with openSample() in api.ts.
export interface SampleDeck {
  document_id: string | null; // null until the backend has stored the deck
  filename: string;
  page_count: number | null;
  problem_count: number;
  model_name: string | null;
  ready: boolean; // the result is stored, so the guide opens at once
  processing_started_at: string | null; // ISO time (UTC) while Gemini works on the deck
}

// A model the student can choose in the upload dialog, from GET /models.
export interface ModelOption {
  id: string; // "default", "lite" or "<provider>:<model>"; sent as ?model= to process a deck
  name: string; // e.g. "Gemini 3.5 Flash" or "openai/gpt-5-mini"
  detail: string; // one line under the name
  note: string; // what happens when the model fails
  is_default: boolean;
}

/** GET /upload-limits. The limits are the same for every format. */
export interface UploadLimits {
  formats: string[]; // file extensions without the dot: "pdf", and "pptx" and "ppt" when the server converts them
  max_upload_mb: number; // the file, and the PDF made from a PPTX or PPT file
  max_pages: number; // pages of a PDF, slides of a PPTX or PPT file
}

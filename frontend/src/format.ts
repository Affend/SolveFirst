// Small display helpers shared by the pages.

import type { Problem, Step } from "./types";

// Guest uploads are deleted this many days after their last upload. It matches GUEST_RETENTION in
// app/models.py.
export const GUEST_RETENTION_DAYS = 7;

/** "Sat, 26 Dec 2026, 14:05": the time a guest upload is deleted, in the reader's time zone. */
export function formatDeletionTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "1 step", "3 steps" */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** The page a problem comes from. Falls back to its first step for very old data. */
export function problemPage(problem: Problem): number | null {
  return problem.page_number ?? problem.steps[0]?.page_number ?? null;
}

/** The formulas a problem's steps use, each once, in the order they first appear. */
export function formulasUsed(problem: Problem): string[] {
  const formulas = problem.steps.map((step) => step.formula?.trim() ?? "").filter(Boolean);
  return [...new Set(formulas)];
}

/** The slide text an AI-derived step is based on (the rule or method it applies), or null.
 * Only quotes our check found on that page are shown, so a student never sees an unchecked source. */
export function aiStepSource(step: Step): string | null {
  const quote = step.source_quote.trim();
  return step.ai_derived && step.quote_verified && quote ? quote : null;
}

/** Number of steps the AI filled in (not shown in the slides). */
export function countAiDerived(problem: Problem): number {
  return problem.steps.filter((step) => step.ai_derived).length;
}

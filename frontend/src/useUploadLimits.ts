import { useEffect, useState } from "react";
import { getUploadLimits } from "./api";
import type { UploadLimits } from "./types";

/**
 * The backend's defaults. The dialog uses them until GET /upload-limits answers, and when it
 * fails: the backend checks every upload again, so a wrong guess only moves the error there.
 */
export const DEFAULT_UPLOAD_LIMITS: UploadLimits = { formats: ["pdf", "pptx", "ppt"], max_upload_mb: 30, max_pages: 150 };

// The limits change only when the server's settings change, so one request per page load is enough.
let loaded: Promise<UploadLimits> | null = null;

/** The formats and limits of an upload on this server. */
export function useUploadLimits(): UploadLimits {
  const [limits, setLimits] = useState<UploadLimits>(DEFAULT_UPLOAD_LIMITS);
  useEffect(() => {
    let active = true;
    loaded ??= getUploadLimits().catch(() => {
      loaded = null; // try again the next time the dialog opens
      return DEFAULT_UPLOAD_LIMITS;
    });
    void loaded.then((answer) => {
      if (active) setLimits(answer);
    });
    return () => {
      active = false;
    };
  }, []);
  return limits;
}

/** "PDF, PPTX or PPT": the formats as a student reads them. */
export function formatList(formats: string[]): string {
  const names = formats.map((format) => format.toUpperCase());
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** The extension of a file name without the dot, in lower case: "pptx". Empty when it has none. */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/** The value of an <input type="file" accept>: extensions and MIME types. */
export function acceptAttribute(formats: string[]): string {
  const mime: Record<string, string> = {
    pdf: "application/pdf",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ppt: "application/vnd.ms-powerpoint",
  };
  return formats.flatMap((format) => [`.${format}`, mime[format]].filter(Boolean)).join(",");
}

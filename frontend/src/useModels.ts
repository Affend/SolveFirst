import { useEffect, useState } from "react";
import { DEFAULT_MODEL, getModels } from "./api";
import type { ModelOption } from "./types";

// Every server offers the default model. The dialog shows it alone while the list loads, and when
// the list can't be loaded.
const FALLBACK_MODELS: ModelOption[] = [
  {
    id: DEFAULT_MODEL,
    name: "Default model",
    detail: "Default model for extracting problems and structuring solutions.",
    note: "",
    is_default: true,
  },
];

// The list changes only when the server's settings change, so it loads once for each page load.
let loaded: Promise<ModelOption[]> | null = null;

function loadModels(): Promise<ModelOption[]> {
  loaded ??= getModels().catch((error: unknown) => {
    loaded = null; // try again the next time the dialog opens
    throw error;
  });
  return loaded;
}

/** The models a student can choose to process a deck, the default first. */
export function useModels(): ModelOption[] {
  const [models, setModels] = useState<ModelOption[]>(FALLBACK_MODELS);
  useEffect(() => {
    let current = true;
    loadModels()
      .then((list) => current && list.length > 0 && setModels(list))
      .catch(() => current && setModels(FALLBACK_MODELS));
    return () => {
      current = false;
    };
  }, []);
  return models;
}

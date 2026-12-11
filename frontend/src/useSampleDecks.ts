import { useEffect, useState } from "react";
import { Binary, ChartNoAxesCombined, Waves, type LucideIcon } from "lucide-react";
import { getSamples } from "./api";
import type { SampleDeck } from "./types";

export interface SampleCard {
  match: RegExp; // the card opens the stored sample whose file name matches
  subject: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

// The workspace sample cards show fixed text, so they look the same while the samples load.
export const SAMPLE_CARDS: SampleCard[] = [
  {
    match: /arithmetic/i,
    subject: "CODING",
    icon: Binary,
    title: "Arithmetic coding",
    description: "Work through examples from the arithmetic coding slides.",
  },
  {
    match: /analog|adc/i,
    subject: "ADC",
    icon: Waves,
    title: "Analog-to-digital conversion",
    description: "Work through examples from the ADC slides.",
  },
  {
    match: /dft/i,
    subject: "SIGNALS",
    icon: ChartNoAxesCombined,
    title: "N-point DFT",
    description: "Explore the N-point DFT of a first-order system.",
  },
];

/** The stored sample decks. If the server can't be reached, the list stays empty. */
export function useSampleDecks(): SampleDeck[] {
  const [samples, setSamples] = useState<SampleDeck[]>([]);
  useEffect(() => {
    getSamples()
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);
  return samples;
}

/** The stored deck a card opens, or undefined when the backend has no such sample. */
export function findSampleDeck(card: SampleCard, samples: SampleDeck[]): SampleDeck | undefined {
  return samples.find((sample) => card.match.test(sample.filename));
}

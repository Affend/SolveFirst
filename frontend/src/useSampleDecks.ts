import { useEffect, useState } from "react";
import { Binary, ChartNoAxesCombined, Waves, type LucideIcon } from "lucide-react";
import { getSamples } from "./api";
import type { SampleDeck } from "./types";

export interface SampleCard {
  match: RegExp; // the card opens the stored sample whose file name matches
  file: string; // the slides in public/sample-decks/, which the backend also stores at startup
  subject: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

// The workspace sample cards show fixed text, so they look the same while the samples load.
export const SAMPLE_CARDS: SampleCard[] = [
  {
    match: /arithmetic/i,
    file: "Arithmetic Coding Sample Deck.pdf",
    subject: "CODING",
    icon: Binary,
    title: "Arithmetic coding",
    description: "Work through examples from the arithmetic coding slides.",
  },
  {
    match: /analog|adc/i,
    file: "Analog-to-Digital Conversion (ADC) Sample Deck.pdf",
    subject: "ADC",
    icon: Waves,
    title: "Analog-to-digital conversion",
    description: "Work through examples from the ADC slides.",
  },
  {
    match: /dft/i,
    file: "N-point DFT Sample Deck.pdf",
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

/** The sample a card opens (ready or not), or undefined when the backend doesn't list it. */
export function findSampleDeck(card: SampleCard, samples: SampleDeck[]): SampleDeck | undefined {
  return samples.find((sample) => card.match.test(sample.filename));
}

/** The web address of a card's slides, served by the web app itself. */
export function samplePdfUrl(card: SampleCard): string {
  return `${import.meta.env.BASE_URL}sample-decks/${encodeURIComponent(card.file)}`;
}

/** The card of a stored sample, found by the sample's file name. */
export function findSampleCard(filename: string): SampleCard | undefined {
  return SAMPLE_CARDS.find((card) => card.match.test(filename));
}

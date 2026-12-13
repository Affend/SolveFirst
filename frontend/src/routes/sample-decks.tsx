import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Download, Info, Link2, ListOrdered, ScanText, type LucideIcon } from "lucide-react";
import { SampleAction, SampleDeckLink, SampleError } from "../components/SampleDeckLink";
import { cn } from "cn";
import { PageIntro, WorkspaceLayout } from "../components/WorkspaceLayout";
import {
  cardGrid,
  iconTile,
  monoLabel,
  sampleArrow,
  sampleCard,
  sampleTitle,
  sectionTitle,
  textLink,
} from "../components/workspace-ui";
import { plural } from "../format";
import { SAMPLE_CARDS, samplePdfUrl, useSampleDecks } from "../useSampleDecks";

// The three parts of a sample guide, in the order a student uses them.
const GUIDE_STEPS: { icon: LucideIcon; title: string; detail: string }[] = [
  { icon: ScanText, title: "Start with the example problems", detail: "Each problem comes from a slide in the deck." },
  { icon: ListOrdered, title: "Follow the numbered steps", detail: "Given, Asked, Concept, Formulas and Work." },
  { icon: Link2, title: "Check the slide citations", detail: "Open the slide that each step comes from." },
];

/** Ready-made study guides from the team's engineering slides. They open without an upload. */
export const Route = createFileRoute("/sample-decks")({ component: SampleDecksPage });

function SampleDecksPage() {
  const samples = useSampleDecks();

  return (
    <WorkspaceLayout current="sample-decks" title="Sample decks">
      <PageIntro title="Sample decks">
        Open a ready-made study guide from the team’s engineering slides. No PDF upload needed.
      </PageIntro>
      <section className="flex flex-col gap-3.5 min-[900px]:gap-4" aria-labelledby="engineering-decks-title">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id="engineering-decks-title" className={sectionTitle}>
            Engineering decks
          </h2>
          <p className="text-[12px] font-medium text-db-muted min-[900px]:text-[13px]">{plural(SAMPLE_CARDS.length, "sample deck")}</p>
        </div>
        <ul className={cardGrid}>
          {SAMPLE_CARDS.map((card) => {
            const { icon: Icon, subject, title, description } = card;
            return (
              <li key={title} className="flex flex-col gap-2.5">
                <SampleDeckLink
                  card={card}
                  samples={samples}
                  // Side by side, the cards keep one height so their buttons line up.
                  className={cn(sampleCard, "h-auto flex-1 gap-2.5 p-[17px] min-[720px]:min-h-[218px] min-[900px]:min-h-[260px] min-[900px]:gap-3.5 min-[900px]:p-6")}
                >
                  {(state) => (
                    <>
                      <span className="flex items-center justify-between">
                        <span className={cn(iconTile, "size-10 min-[900px]:size-12 min-[900px]:rounded-[10px]")}>
                          <Icon size={18} aria-hidden="true" />
                        </span>
                        <span className={monoLabel}>{subject}</span>
                      </span>
                      <span className={cn(sampleTitle, "text-[16px] leading-[1.35] min-[900px]:text-[19px]")}>{title}</span>
                      <span className="text-[13px] leading-normal text-db-muted min-[900px]:text-[15px]">{description}</span>
                      <SampleError state={state} className="min-[900px]:text-[13px]" />
                      <span className="mt-auto inline-flex items-center gap-[7px] self-start rounded-[7px] bg-db-tile px-2.5 py-2 text-[12px] leading-[1.2] font-semibold text-db-accent group-hover/sample:bg-[#35285a] min-[900px]:px-3 min-[900px]:py-2.5 min-[900px]:text-[13px]">
                        <SampleAction
                          state={state}
                          label="Open sample guide"
                          icon={<ArrowRight size={14} aria-hidden="true" className={sampleArrow} />}
                        />
                      </span>
                    </>
                  )}
                </SampleDeckLink>
                {/* Outside the card: a link can't hold another link. */}
                <a className={cn(textLink, "self-start px-1 text-db-muted")} href={samplePdfUrl(card)} download>
                  <Download size={14} aria-hidden="true" className="text-db-accent" />
                  Download the slides (PDF)
                </a>
              </li>
            );
          })}
        </ul>
      </section>
      <aside
        className="flex flex-col gap-4 rounded-xl border border-db-border bg-db-surface px-[18px] py-4 min-[900px]:gap-5 min-[900px]:px-6 min-[900px]:py-6"
        aria-labelledby="sample-note-title"
      >
        <div className="flex items-center gap-3">
          <Info size={18} aria-hidden="true" className="flex-none text-db-accent" />
          <h2 id="sample-note-title" className="text-[15px] leading-[1.3] font-semibold text-db-text min-[900px]:text-[18px]">
            What’s inside a sample guide?
          </h2>
        </div>
        <ol className="grid grid-cols-[minmax(0,1fr)] gap-3 min-[720px]:grid-cols-3 min-[900px]:gap-4">
          {GUIDE_STEPS.map(({ icon: Icon, title, detail }, index) => (
            <li key={title} className="flex items-start gap-3 rounded-[10px] bg-db-well p-3.5 min-[900px]:p-4">
              <span className={cn(iconTile, "size-10 rounded-lg")}>
                <Icon size={17} aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-col gap-1 text-[13px] leading-normal text-db-muted min-[900px]:text-[14px]">
                <span className={monoLabel}>STEP {index + 1}</span>
                <strong className="text-[14px] leading-[1.35] font-semibold text-db-text min-[900px]:text-[15px]">
                  {title}
                </strong>
                <span>{detail}</span>
              </span>
            </li>
          ))}
        </ol>
      </aside>
    </WorkspaceLayout>
  );
}

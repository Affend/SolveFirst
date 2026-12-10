import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Info } from "lucide-react";
import { SampleDeckLink } from "../components/SampleDeckLink";
import { cn } from "cn";
import { PageIntro, WorkspaceLayout } from "../components/WorkspaceLayout";
import {
  cardGrid,
  iconTile,
  monoLabel,
  sampleArrow,
  sampleCard,
  sampleTitle,
} from "../components/workspace-ui";
import { plural } from "../format";
import { findSampleDeck, SAMPLE_CARDS, useSampleDecks } from "../useSampleDecks";

/** Ready-made study guides from the team's engineering slides. They open without an upload. */
export const Route = createFileRoute("/sample-decks")({ component: SampleDecksPage });

function SampleDecksPage() {
  const samples = useSampleDecks();

  return (
    <WorkspaceLayout current="sample-decks" title="Sample decks">
      <PageIntro title="Sample decks">
        Open a ready-made study guide from the team’s engineering slides. No PDF upload needed.
      </PageIntro>
      <section className="flex flex-col gap-3.5" aria-labelledby="engineering-decks-title">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2
            id="engineering-decks-title"
            className="text-[22px] leading-[1.3] font-[650] tracking-[-0.015em] text-db-text"
          >
            Engineering decks
          </h2>
          <p className="text-[12px] font-medium text-db-muted">{plural(SAMPLE_CARDS.length, "sample deck")}</p>
        </div>
        <ul className={cardGrid}>
          {SAMPLE_CARDS.map((card) => {
            const { icon: Icon, subject, title, description } = card;
            return (
              <li key={title}>
                <SampleDeckLink
                  deck={findSampleDeck(card, samples)}
                  // Side by side, the cards keep one height so their buttons line up.
                  className={cn(sampleCard, "gap-2.5 p-[17px] min-[720px]:min-h-[218px]")}
                >
                  <span className="flex items-center justify-between">
                    <span className={cn(iconTile, "size-10")}>
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className={monoLabel}>{subject}</span>
                  </span>
                  <span className={cn(sampleTitle, "text-[16px] leading-[1.35]")}>{title}</span>
                  <span className="text-[13px] leading-normal text-db-muted">{description}</span>
                  <span className="mt-auto inline-flex items-center gap-[7px] self-start rounded-[7px] bg-db-tile px-2.5 py-2 text-[12px] leading-[1.2] font-semibold text-db-accent group-hover/sample:bg-[#35285a]">
                    <span>Open sample guide</span>
                    <ArrowRight size={14} aria-hidden="true" className={sampleArrow} />
                  </span>
                </SampleDeckLink>
              </li>
            );
          })}
        </ul>
      </section>
      <aside
        className="flex items-center gap-3 rounded-[9px] border border-db-border bg-db-surface px-[18px] py-4"
        aria-labelledby="sample-note-title"
      >
        <Info size={18} aria-hidden="true" className="flex-none text-db-accent" />
        <div className="flex flex-col gap-[5px] text-[13px] leading-normal text-db-muted">
          <p id="sample-note-title" className="text-[14px] leading-[1.3] font-semibold text-db-text">
            What’s inside a sample guide?
          </p>
          <p>
            Start with the example problems, follow the numbered steps, and check the slide citations as
            you go.
          </p>
        </div>
      </aside>
    </WorkspaceLayout>
  );
}

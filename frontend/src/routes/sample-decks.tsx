import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Info } from "lucide-react";
import { SampleDeckLink } from "../components/SampleDeckLink";
import { WorkspaceLayout } from "../components/WorkspaceLayout";
import { plural } from "../format";
import { findSampleDeck, SAMPLE_CARDS, useSampleDecks } from "../useSampleDecks";

/** Ready-made study guides from the team's engineering slides. They open without an upload. */
export const Route = createFileRoute("/sample-decks")({ component: SampleDecksPage });

function SampleDecksPage() {
  const samples = useSampleDecks();

  return (
    <WorkspaceLayout current="sample-decks" title="Sample decks">
      <div className="db-intro">
        <h1>Sample decks</h1>
        <p>Open a ready-made study guide from the team’s engineering slides. No PDF upload needed.</p>
      </div>
      <section className="db-library" aria-labelledby="engineering-decks-title">
        <div className="db-collection-heading">
          <h2 id="engineering-decks-title">Engineering decks</h2>
          <p>{plural(SAMPLE_CARDS.length, "sample deck")}</p>
        </div>
        <ul className="db-samples">
          {SAMPLE_CARDS.map((card) => {
            const { icon: Icon, subject, title, description } = card;
            return (
              <li key={title}>
                <SampleDeckLink deck={findSampleDeck(card, samples)} className="db-sample-card db-sample-card-large">
                  <span className="db-sample-header">
                    <span className="db-icon-tile db-icon-tile-sample">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="db-mono-label">{subject}</span>
                  </span>
                  <span className="db-sample-title">{title}</span>
                  <span className="db-sample-description">{description}</span>
                  <span className="db-sample-button">
                    <span>Open sample guide</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </span>
                </SampleDeckLink>
              </li>
            );
          })}
        </ul>
      </section>
      <aside className="db-note" aria-labelledby="sample-note-title">
        <Info size={18} aria-hidden="true" />
        <div className="db-note-copy">
          <p id="sample-note-title" className="db-note-title">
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

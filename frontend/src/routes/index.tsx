import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowDown,
  ArrowUpRight,
  Binary,
  BookOpen,
  Cpu,
  Eye,
  FileText,
  Layers,
  Link as LinkIcon,
  ListOrdered,
  LogIn,
  Sparkles,
  Upload,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { getSamples } from "../api";
import { displayName, useAuth } from "../useAuth";
import type { SampleDeck } from "../types";
import "../landing.css";

const REPOSITORY_URL = "https://github.com/Reynadi531/SolveFirst";

const SURVEY_FINDINGS = [
  { percent: "81%", label: ["find slides difficult", "to understand"] },
  { percent: "67%", label: ["say there are too few", "worked examples"] },
  { percent: "71%", label: ["prefer worked", "examples first"] },
];

const WORKFLOW_STEPS: { number: string; icon: LucideIcon; title: string; text: string }[] = [
  {
    number: "01",
    icon: Upload,
    title: "Upload your lecture PDF",
    text: "SolveFirst finds the examples and exercises already in your deck. No prompts needed.",
  },
  {
    number: "02",
    icon: ListOrdered,
    title: "Work through each problem",
    text: "See what’s given, what’s asked, and which formulas to use before you work through the numbered steps.",
  },
  {
    number: "03",
    icon: LinkIcon,
    title: "Check the original slide",
    text: "Open the cited slide from any step. Unverified quotes are flagged, and AI-derived steps are labeled.",
  },
];

// The sample cards show fixed text. Each card opens the stored deck whose file name contains `match`.
const SAMPLE_CARDS: { match: RegExp; subject: string; icon: LucideIcon; title: string }[] = [
  { match: /arithmetic/i, subject: "CODING", icon: Binary, title: "Arithmetic coding" },
  { match: /analog|adc/i, subject: "ADC", icon: Cpu, title: "Analog-to-digital conversion" },
  { match: /dft/i, subject: "SIGNALS", icon: Activity, title: "N-point DFT" },
];

const PREVIEW_SECTIONS = [
  ["Given", "Identify the first-order system."],
  ["Asked", "Find the N-point DFT."],
  ["Concept", "Discrete Fourier transform"],
  ["Formulas", "Formulas used in the solution"],
  ["Numbered steps", "Follow the solution in order."],
  ["Final answer", "Review the result."],
];

/** The public front page: what SolveFirst does, a preview, and the stored sample decks. */
export const Route = createFileRoute("/")({ component: LandingPage });

function LandingPage() {
  const [samples, setSamples] = useState<SampleDeck[]>([]);

  // If the server can't be reached, the cards still show and point to the upload page.
  useEffect(() => {
    getSamples()
      .then(setSamples)
      .catch(() => setSamples([]));
  }, []);

  return (
    <div className="landing">
      <LandingHeader />
      <main>
        <Hero />
        <ProductShowcase />
        <SurveyEvidence />
        <HowItWorks />
        <SampleDecks samples={samples} />
      </main>
      <LandingFooter />
    </div>
  );
}

function LandingHeader() {
  const { user } = useAuth();
  // Once the page leaves the top, the header turns to dark glass (.lp-header.is-scrolled).
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header className={scrolled ? "lp-header is-scrolled" : "lp-header"}>
      <Link to="/" className="lp-wordmark" aria-label="SolveFirst home">
        <span className="lp-brand-tile">
          <Layers size={19} aria-hidden="true" />
        </span>
        <span className="lp-product-name">SolveFirst</span>
      </Link>
      <nav className="lp-nav" aria-label="Sections">
        <a href="#how-it-works">How it works</a>
        <a href="#sample-decks">Sample decks</a>
      </nav>
      <div className="lp-account">
        <a className="lp-github-link" href={REPOSITORY_URL} target="_blank" rel="noreferrer">
          <GitHubMark size={16} />
          <span>GitHub</span>
        </a>
        <Link to="/login" className="lp-sign-in">
          {user ? <UserRound size={15} aria-hidden="true" /> : <LogIn size={15} aria-hidden="true" />}
          <span>{user ? displayName(user) : "Sign in"}</span>
        </Link>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="lp-hero">
      <div className="lp-hero-grid" aria-hidden="true" />
      <p className="lp-category">
        <BookOpen size={13} aria-hidden="true" />
        <span>LECTURE PDF → STUDY GUIDE</span>
      </p>
      <h1 className="lp-headline">
        <span>Learn from your slides,</span>
        <span className="lp-headline-accent">step by step</span>
      </h1>
      <p className="lp-hero-description">
        Turn lecture PDFs into worked examples. Start with the problems already in your slides, then
        follow each step back to its source.
      </p>
      <div className="lp-hero-actions">
        <Link to="/upload" className="lp-button lp-button-primary">
          <Upload size={17} aria-hidden="true" />
          <span>Upload PDF</span>
        </Link>
        <a href="#sample-decks" className="lp-button lp-button-secondary">
          <ArrowDown size={17} aria-hidden="true" />
          <span>View a sample</span>
        </a>
      </div>
      <p className="lp-reassurance">
        <FileText size={14} aria-hidden="true" />
        <span>PDF slides only · Continue as a guest</span>
      </p>
    </section>
  );
}

function ProductShowcase() {
  return (
    <section className="lp-showcase" aria-label="Study guide preview">
      <div className="lp-preview">
        <div className="lp-preview-toolbar">
          <div className="lp-preview-title">
            <BookOpen size={16} aria-hidden="true" />
            <strong>Study guide</strong>
            <span className="lp-divider">/</span>
            <span>N-point DFT</span>
          </div>
          <span className="lp-preview-badge">
            <Eye size={13} aria-hidden="true" />
            <span>SAMPLE PREVIEW</span>
          </span>
        </div>
        <div className="lp-preview-columns">
          <aside className="lp-preview-sidebar">
            <p className="lp-mono-label lp-muted-label">EXAMPLE PROBLEMS</p>
            <div className="lp-selected-problem">
              <span className="lp-mono-label">01</span>
              <span>N-point DFT of a first-order system</span>
            </div>
          </aside>
          <div className="lp-worked-example">
            <p className="lp-mono-label">WORKED EXAMPLE</p>
            <h2 className="lp-problem-title">N-point DFT of a first-order system</h2>
            {PREVIEW_SECTIONS.map(([label, description]) => (
              <div className="lp-preview-row" key={label}>
                <span className="lp-preview-row-label">{label}</span>
                <span>{description}</span>
              </div>
            ))}
          </div>
          <aside className="lp-source-panel">
            <p className="lp-source-heading">
              <FileText size={15} aria-hidden="true" />
              <span>Source slide</span>
            </p>
            <div className="lp-slide">
              <span className="lp-mono-label lp-slide-topic">N-POINT DFT</span>
              <strong>First-order system</strong>
              <span className="lp-slide-line" style={{ width: 183 }} />
              <span className="lp-slide-line" style={{ width: 151 }} />
              <span className="lp-slide-line" style={{ width: 173 }} />
            </div>
            <div className="lp-provenance">
              <p className="lp-provenance-linked">
                <LinkIcon size={13} aria-hidden="true" />
                <span>Linked to the original slide</span>
              </p>
              <p>
                <Sparkles size={13} aria-hidden="true" />
                <span>AI-derived steps are labeled</span>
              </p>
            </div>
          </aside>
        </div>
      </div>
      <p className="lp-caption">Illustrative preview · N-point DFT sample</p>
    </section>
  );
}

function SurveyEvidence() {
  return (
    <section className="lp-survey" aria-label="Student survey evidence">
      <div className="lp-survey-context">
        <p className="lp-mono-label">NOV 2026 STUDENT SURVEY</p>
        <p>21 students across 7 faculties</p>
      </div>
      {SURVEY_FINDINGS.map((finding) => (
        <div className="lp-survey-finding" key={finding.percent}>
          <strong>{finding.percent}</strong>
          <p>
            {finding.label[0]}
            <br />
            {finding.label[1]}
          </p>
        </div>
      ))}
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="lp-section" id="how-it-works" aria-labelledby="how-it-works-title">
      <div className="lp-section-heading">
        <p className="lp-mono-label">HOW IT WORKS</p>
        <h2 id="how-it-works-title">From slide deck to study guide</h2>
        <p>Start with your lecturer’s own examples, not a generic summary.</p>
      </div>
      <ol className="lp-steps">
        {WORKFLOW_STEPS.map(({ number, icon: Icon, title, text }) => (
          <li className="lp-step" key={number}>
            <div className="lp-step-header">
              <span className="lp-step-icon">
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="lp-mono-label lp-step-number">{number}</span>
            </div>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SampleDecks({ samples }: { samples: SampleDeck[] }) {
  return (
    <section
      className="lp-section lp-samples"
      id="sample-decks"
      aria-labelledby="sample-decks-title"
    >
      <div className="lp-section-heading">
        <p className="lp-mono-label">SAMPLE DECKS</p>
        <h2 id="sample-decks-title">Try it with a sample deck</h2>
        <p>Open a ready-made study guide from the team’s engineering slides. No upload needed.</p>
      </div>
      <ul className="lp-sample-row">
        {SAMPLE_CARDS.map(({ match, subject, icon: Icon, title }) => {
          const deck = samples.find((sample) => match.test(sample.filename));
          const content = (
            <>
              <span className="lp-sample-category">
                <Icon size={17} aria-hidden="true" />
                <span className="lp-mono-label">{subject}</span>
              </span>
              <span className="lp-sample-title">{title}</span>
              <span className="lp-sample-action">
                <span>View sample</span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </span>
            </>
          );
          return (
            <li key={title}>
              {deck ? (
                <Link
                  className="lp-sample-card"
                  to="/documents/$documentId"
                  params={{ documentId: deck.document_id }}
                >
                  {content}
                </Link>
              ) : (
                <Link className="lp-sample-card" to="/upload">
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LandingFooter() {
  return (
    <footer className="lp-footer">
      <p className="lp-footer-credit">
        <Layers size={17} aria-hidden="true" />
        <span>SolveFirst</span>
      </p>
      <p className="lp-team-credit">Four Horsemen · Universitas Telkom · STACK 2026</p>
      <a className="lp-footer-link" href={REPOSITORY_URL} target="_blank" rel="noreferrer">
        <span>GitHub</span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </footer>
  );
}

/** Lucide dropped its brand icons, so the GitHub mark is drawn here. */
function GitHubMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

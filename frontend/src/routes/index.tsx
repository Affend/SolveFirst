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
import { UploadPdfButton } from "../components/UploadDialog";
import { displayName, useAuth } from "../useAuth";
import type { SampleDeck } from "../types";

// Shared class lists. Each pair of buttons and each row of cards uses one list.
const BUTTON =
  "inline-flex h-[50px] items-center gap-[9px] rounded-[9px] px-5 text-[14px] font-[650] text-lp-text transition-[filter,border-color] duration-150 ease-[ease]";
const SAMPLE_CARD =
  "flex h-full flex-col overflow-hidden rounded-[11px] border border-lp-border-strong bg-lp-surface-raised transition-[border-color,translate] duration-150 ease-[ease] hover:-translate-y-0.5 hover:border-[#5b4a8a]";

const REPOSITORY_URL = "https://github.com/Reynadi531/SolveFirst";

const SURVEY_FINDINGS = [
  { percent: "81%", label: ["find slides difficult", "to understand"] },
  { percent: "67%", label: ["say there are too few", "worked examples"] },
  { percent: "71%", label: ["prefer worked", "examples first"] },
];

const WORKFLOW_STEPS: {
  number: string;
  icon: LucideIcon;
  title: string;
  text: string;
}[] = [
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
const SAMPLE_CARDS: {
  match: RegExp;
  subject: string;
  icon: LucideIcon;
  title: string;
}[] = [
  {
    match: /arithmetic/i,
    subject: "CODING",
    icon: Binary,
    title: "Arithmetic coding",
  },
  {
    match: /analog|adc/i,
    subject: "ADC",
    icon: Cpu,
    title: "Analog-to-digital conversion",
  },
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
    <div
      data-landing
      className="relative z-0 min-h-screen overflow-x-clip bg-lp-bg font-inter text-base text-lp-text **:[scrollbar-width:auto] [--lp-gutter:20px] min-[760px]:[--lp-gutter:48px] min-[1040px]:[--lp-gutter:120px]"
    >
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
  // Once the page leaves the top, the header turns to dark glass (data-scrolled).
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header
      data-scrolled={scrolled || undefined}
      className="lp-gutter-x sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-lp-border bg-lp-bg-header py-3.5 transition-[background-color,border-color,box-shadow,backdrop-filter] duration-250 ease-[ease] motion-reduce:transition-none min-[1040px]:h-[76px] min-[1040px]:flex-nowrap min-[1040px]:py-0 data-scrolled:border-b-[rgba(255,255,255,0.08)] data-scrolled:bg-[rgba(12,11,21,0.62)] data-scrolled:shadow-[0_8px_28px_rgba(0,0,0,0.35)] data-scrolled:backdrop-blur-[16px] data-scrolled:backdrop-saturate-[160%]"
    >
      <Link
        to="/"
        className="flex items-center gap-2.5"
        aria-label="SolveFirst home"
      >
        <span className="grid size-[34px] place-items-center rounded-[9px] bg-[#7e54e4] text-lp-text">
          <Layers size={19} aria-hidden="true" />
        </span>
        <span className="text-[21px] font-bold tracking-[-0.033em]">
          SolveFirst
        </span>
      </Link>
      <nav
        className="hidden items-center gap-[34px] text-[14px] font-[550] text-lp-muted min-[760px]:flex"
        aria-label="Sections"
      >
        <a href="#how-it-works" className="hover:text-lp-text">
          How it works
        </a>
        <a href="#sample-decks" className="hover:text-lp-text">
          Sample decks
        </a>
      </nav>
      <div className="flex items-center gap-[13px]">
        <a
          className="inline-flex items-center gap-2 rounded-[7px] border border-lp-border px-[13px] py-[9px] text-[13px] leading-tight font-[550] text-lp-text hover:border-lp-border-strong [&>svg]:text-lp-muted"
          href={REPOSITORY_URL}
          target="_blank"
          rel="noreferrer"
        >
          <GitHubMark size={16} />
          <span className="max-[759px]:hidden">GitHub</span>
        </a>
        <Link
          to="/login"
          className="inline-flex items-center gap-[7px] rounded-[7px] border border-[#573e86] bg-lp-accent-soft px-3.5 py-[9px] text-[13px] leading-tight font-[650] text-[#e9ddff] hover:border-[#7255b4] [&>svg]:text-[#c6aeff]"
        >
          {user ? (
            <UserRound size={15} aria-hidden="true" />
          ) : (
            <LogIn size={15} aria-hidden="true" />
          )}
          <span>{user ? displayName(user) : "Sign in"}</span>
        </Link>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="lp-gutter-x relative flex flex-col items-center overflow-hidden pt-14 pb-[41px] text-center min-[760px]:pt-[77px]">
      <div
        className="lp-hero-grid absolute inset-0 -z-1 after:absolute after:inset-0 after:bg-[linear-gradient(to_bottom,rgba(12,11,21,0),var(--color-lp-bg))] after:content-['']"
        aria-hidden="true"
      />
      <p className="lp-mono-label inline-flex items-center gap-2 rounded-[20px] border border-[#423160] bg-[#231a35] px-[13px] py-2 text-lp-accent">
        <BookOpen size={13} aria-hidden="true" />
        <span>LECTURE PDF → STUDY GUIDE</span>
      </p>
      <h1 className="flex flex-col items-center pt-[19px] pb-[18px] text-[length:clamp(2.5rem,11vw,4.875rem)] leading-[1.03] font-[720] tracking-[-0.064em]">
        <span>Learn from your slides,</span>
        <span className="bg-[linear-gradient(to_bottom,#d9c8ff,#9c75ff)] bg-clip-text whitespace-nowrap text-transparent">
          step by step
        </span>
      </h1>
      <p className="max-w-[565px] text-[18px] leading-[1.55] text-lp-muted">
        Turn lecture PDFs into worked examples. Start with the problems already
        in your slides, then follow each step back to its source.
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-[27px]">
        <UploadPdfButton
          className={`${BUTTON} border border-[#9b77f0] bg-[linear-gradient(to_bottom,var(--color-lp-primary-top),var(--color-lp-primary-bottom))] hover:brightness-[1.12]`}
        >
          <Upload size={17} aria-hidden="true" />
          <span>Upload PDF</span>
        </UploadPdfButton>
        <a
          href="#sample-decks"
          className={`${BUTTON} border border-[#353147] bg-[#151322] hover:border-[#4d4766] [&>svg]:text-lp-accent`}
        >
          <ArrowDown size={17} aria-hidden="true" />
          <span>View a sample</span>
        </a>
      </div>
      <p className="flex items-center gap-[7px] pt-3.5 text-[13px] text-lp-faint">
        <FileText size={14} aria-hidden="true" />
        <span>PDF slides only · Continue as a guest</span>
      </p>
    </section>
  );
}

function ProductShowcase() {
  return (
    <section
      className="lp-gutter-x flex flex-col items-center gap-3 pb-[58px]"
      aria-label="Study guide preview"
    >
      <div className="w-full max-w-[1060px] overflow-hidden rounded-[15px] border border-[#403356] bg-[#131121]">
        <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 border-b border-[#302740] bg-[#1b172b] px-[19px] py-2.5 text-[13px] text-lp-muted">
          <div className="flex items-center gap-2.5 [&>svg]:text-lp-accent">
            <BookOpen size={16} aria-hidden="true" />
            <strong className="font-[650] text-lp-text">Study guide</strong>
            <span className="text-[#6e647f]">/</span>
            <span>N-point DFT</span>
          </div>
          <span className="lp-mono-label inline-flex items-center gap-1.5 rounded-[5px] bg-[#2a2041] px-2 py-[5px] text-lp-accent">
            <Eye size={13} aria-hidden="true" />
            <span>SAMPLE PREVIEW</span>
          </span>
        </div>
        <div className="flex flex-col min-[760px]:min-h-[350px] min-[760px]:flex-row">
          <aside className="hidden flex-col gap-[13px] border-r border-[#302740] bg-[#11101d] p-4 min-[760px]:flex min-[760px]:w-[205px] min-[760px]:flex-none">
            <p className="lp-mono-label text-[#9b92af]">EXAMPLE PROBLEMS</p>
            <div className="flex gap-2 rounded-[7px] border border-[#45336a] bg-[#281e3e] p-2.5 text-[12px] leading-[1.4] font-semibold">
              <span className="lp-mono-label text-lp-accent">01</span>
              <span>N-point DFT of a first-order system</span>
            </div>
          </aside>
          <div className="flex flex-1 flex-col gap-[11px] px-[22px] py-5">
            <p className="lp-mono-label text-lp-accent">WORKED EXAMPLE</p>
            <h2 className="text-[23px] leading-[1.17] font-[690] tracking-[-0.024em] text-lp-text">
              N-point DFT of a first-order system
            </h2>
            {PREVIEW_SECTIONS.map(([label, description]) => (
              <div
                className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-[#282339] text-[12px] text-lp-muted"
                key={label}
              >
                <span className="w-[110px] flex-none font-[650] text-lp-accent">
                  {label}
                </span>
                <span>{description}</span>
              </div>
            ))}
          </div>
          <aside className="hidden flex-col gap-3 border-l border-[#302740] bg-[#161324] px-4 py-5 min-[1040px]:flex min-[1040px]:w-[294px] min-[1040px]:flex-none">
            <p className="flex items-center gap-2 text-[13px] font-[650] [&>svg]:text-lp-accent">
              <FileText size={15} aria-hidden="true" />
              <span>Source slide</span>
            </p>
            <div className="flex h-[147px] flex-col gap-2 rounded-[7px] bg-[linear-gradient(145deg,#eeeafb,#dcd3f2)] px-[15px] py-3.5 text-[#241936]">
              <span className="lp-mono-label text-[#65439d]">N-POINT DFT</span>
              <strong className="text-[17px] leading-[1.15] font-bold">
                First-order system
              </strong>
              <span
                className="block h-[3px] max-w-full rounded-[2px] bg-[#a594c0]"
                style={{ width: 183 }}
              />
              <span
                className="block h-[3px] max-w-full rounded-[2px] bg-[#a594c0]"
                style={{ width: 151 }}
              />
              <span
                className="block h-[3px] max-w-full rounded-[2px] bg-[#a594c0]"
                style={{ width: 173 }}
              />
            </div>
            <div className="flex flex-col gap-1.5 rounded-[7px] border border-[#36274d] bg-[#1e192e] px-2.5 py-[9px] text-[11px] text-lp-muted">
              <p className="flex items-center gap-[7px] font-[550] text-lp-text [&>svg]:flex-none [&>svg]:text-lp-accent">
                <LinkIcon size={13} aria-hidden="true" />
                <span>Linked to the original slide</span>
              </p>
              <p className="flex items-center gap-[7px] [&>svg]:flex-none [&>svg]:text-lp-accent">
                <Sparkles size={13} aria-hidden="true" />
                <span>AI-derived steps are labeled</span>
              </p>
            </div>
          </aside>
        </div>
      </div>
      <p className="text-[12px] text-lp-muted">
        Illustrative preview · N-point DFT sample
      </p>
    </section>
  );
}

function SurveyEvidence() {
  return (
    <section
      className="lp-gutter-x flex flex-col gap-7 border-y border-lp-border bg-lp-bg-band py-[31px] min-[760px]:flex-row min-[760px]:items-center min-[760px]:gap-9"
      aria-label="Student survey evidence"
    >
      <div className="flex flex-col gap-2 text-[14px] text-lp-muted min-[760px]:w-[261px] min-[760px]:flex-none">
        <p className="lp-mono-label text-lp-accent">NOV 2026 STUDENT SURVEY</p>
        <p>21 students across 7 faculties</p>
      </div>
      {SURVEY_FINDINGS.map((finding) => (
        <div
          className="flex flex-col gap-[5px] border-l border-[#302842] pl-6 text-[14px] leading-normal text-lp-muted min-[760px]:flex-1"
          key={finding.percent}
        >
          <strong className="text-[33px] leading-[1.2] font-[690] tracking-[-0.035em] text-lp-text">
            {finding.percent}
          </strong>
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
    <section
      className="lp-gutter-x flex flex-col gap-[34px] py-14 min-[1040px]:pt-[76px] min-[1040px]:pb-[72px]"
      id="how-it-works"
      aria-labelledby="how-it-works-title"
    >
      <div className="flex flex-col gap-2">
        <p className="lp-mono-label text-lp-accent">HOW IT WORKS</p>
        <h2
          id="how-it-works-title"
          className="text-[length:clamp(2rem,7vw,2.75rem)] leading-[1.2] font-bold tracking-[-0.041em] text-lp-text"
        >
          From slide deck to study guide
        </h2>
        <p className="text-[16px] leading-normal text-lp-muted">
          Start with your lecturer’s own examples, not a generic summary.
        </p>
      </div>
      <ol className="grid gap-[22px] min-[760px]:grid-cols-3">
        {WORKFLOW_STEPS.map(({ number, icon: Icon, title, text }) => (
          <li
            className="flex flex-col gap-3 rounded-[11px] border border-lp-border bg-lp-surface px-5 py-[19px] min-[760px]:min-h-[190px]"
            key={number}
          >
            <div className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-lg bg-lp-accent-soft text-lp-accent">
                <Icon size={18} aria-hidden="true" />
              </span>
              <span className="lp-mono-label text-[#9c84d2]">{number}</span>
            </div>
            <h3 className="text-[19px] font-[650] tracking-[-0.018em]">
              {title}
            </h3>
            <p className="text-[15px] leading-normal text-lp-muted">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SampleDecks({ samples }: { samples: SampleDeck[] }) {
  return (
    <section
      className="lp-gutter-x flex flex-col gap-[30px] border-y border-lp-border bg-lp-bg-band-alt py-14 min-[1040px]:pt-16 min-[1040px]:pb-[74px]"
      id="sample-decks"
      aria-labelledby="sample-decks-title"
    >
      <div className="flex flex-col gap-2">
        <p className="lp-mono-label text-lp-accent">SAMPLE DECKS</p>
        <h2
          id="sample-decks-title"
          className="text-[length:clamp(2rem,7vw,2.75rem)] leading-[1.2] font-bold tracking-[-0.041em] text-lp-text"
        >
          Try it with a sample deck
        </h2>
        <p className="text-[16px] leading-normal text-lp-muted">
          Open a ready-made study guide from the team’s engineering slides. No
          upload needed.
        </p>
      </div>
      <ul className="grid gap-[22px] min-[760px]:grid-cols-3">
        {SAMPLE_CARDS.map(({ match, subject, icon: Icon, title }) => {
          const deck = samples.find((sample) => match.test(sample.filename));
          const content = (
            <>
              <span className="flex items-center gap-[9px] px-[18px] pt-[18px] pb-3 text-lp-accent">
                <Icon size={17} aria-hidden="true" />
                <span className="lp-mono-label text-lp-accent">{subject}</span>
              </span>
              <span className="flex-1 px-[18px] pt-[3px] pb-[18px] text-[20px] font-[650] tracking-[-0.018em]">
                {title}
              </span>
              <span className="flex items-center justify-between border-t border-[#2c263d] bg-[#171424] px-[18px] py-3 text-[14px] font-[650] text-lp-accent">
                <span>View sample</span>
                <ArrowUpRight size={16} aria-hidden="true" />
              </span>
            </>
          );
          return (
            <li key={title}>
              {deck ? (
                <Link
                  className={SAMPLE_CARD}
                  to="/documents/$documentId"
                  params={{ documentId: deck.document_id }}
                >
                  {content}
                </Link>
              ) : (
                <Link className={SAMPLE_CARD} to="/dashboard">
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
    <footer className="lp-gutter-x flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-[25px] text-[13px]">
      <p className="flex items-center gap-2.5 text-[17px] font-bold tracking-[-0.024em] [&>svg]:text-lp-accent">
        <Layers size={17} aria-hidden="true" />
        <span>SolveFirst</span>
      </p>
      <p className="text-lp-muted">
        Four Horsemen · Universitas Telkom · STACK 2026
      </p>
      <a
        className="inline-flex items-center gap-1.5 font-semibold text-lp-accent"
        href={REPOSITORY_URL}
        target="_blank"
        rel="noreferrer"
      >
        <span>GitHub</span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </footer>
  );
}

/** Lucide dropped its brand icons, so the GitHub mark is drawn here. */
function GitHubMark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
